import { createClient } from "@supabase/supabase-js";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const execFileAsync = promisify(execFile);
const TABLE = "cr_creator_media_assets_62";
const POLL_MS = Math.max(2000, Number(process.env.POLL_INTERVAL_MS || 5000));
const MAX_BYTES = Math.min(1024 * 1024 * 1024, Math.max(1024 * 1024, Number(process.env.MAX_FILE_BYTES || 52428800)));
const BUCKET = process.env.MEDIA_BUCKET || "crowrules-podcast-studio";
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required. Keep the secret key only in the runner secret store.");
}
const db = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

const log = (event, details = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...details }));
const safeId = value => /^[0-9a-f-]{36}$/i.test(String(value || ""));
const even = value => Math.max(2, Math.floor(Number(value) / 2) * 2);

async function probe(file) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error", "-show_streams", "-show_format", "-of", "json", file
  ], { maxBuffer: 4 * 1024 * 1024, timeout: 30000 });
  return JSON.parse(stdout);
}

function runFfmpeg(args, durationSeconds, onProgress = async () => {}) {
  return new Promise((resolve, reject) => {
    const output = args[args.length - 1];
    const ffmpegArgs = [...args.slice(0, -1), "-progress", "pipe:1", "-nostats", output];
    const child = spawn("ffmpeg", ffmpegArgs, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let pending = "";
    let lastPercent = -1;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() || "";
      for (const line of lines) {
        const match = line.match(/^out_time_ms=(\d+)/);
        if (match && durationSeconds > 0) {
          const pct = Math.min(94, Math.max(5, Math.floor((Number(match[1]) / (durationSeconds * 1000000)) * 90) + 5));
          if (pct >= lastPercent + 5) {
            lastPercent = pct;
            Promise.resolve(onProgress(pct)).catch(err => log("progress_update_error", { error: err.message }));
          }
        }
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-12000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error("FFmpeg exited " + code + ": " + stderr.slice(-2500))));
  });
}

async function updateProgress(asset, progress) {
  const { error } = await db.from(TABLE).update({
    processing_progress: Math.max(0, Math.min(99, progress)),
    updated_at: new Date().toISOString()
  }).eq("id", asset.id).eq("owner_id", asset.owner_id).eq("processing_status", "processing");
  if (error) throw error;
}

async function claimNext() {
  const { data: candidates, error } = await db.from(TABLE)
    .select("id,owner_id,asset_type,bucket_id,storage_path,mime_type,size_bytes,duration_seconds,width,height,thumbnail_path,metadata,media_metadata")
    .eq("processing_status", "ready")
    .in("asset_type", ["audio", "video"])
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) throw error;

  const eligible = (candidates || []).filter(asset =>
    asset.media_metadata?.transcoding?.status == null
  );
  log("ready_candidates_discovered", {
    candidate_count: (candidates || []).length,
    eligible_count: eligible.length
  });

  for (const asset of eligible) {
    if (!safeId(asset.id) || !safeId(asset.owner_id)) continue;
    const now = new Date().toISOString();
    const { data: claimed, error: claimError } = await db.from(TABLE).update({
      processing_status: "processing",
      processing_progress: 3,
      processing_error: null,
      updated_at: now
    }).eq("id", asset.id)
      .eq("owner_id", asset.owner_id)
      .eq("processing_status", "ready")
      .select("id,owner_id,asset_type,bucket_id,storage_path,mime_type,size_bytes,duration_seconds,width,height,thumbnail_path")
      .maybeSingle();
    if (claimError) throw claimError;
    if (claimed) return claimed;
  }
  return null;
}

async function recoverStale() {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data, error } = await db.from(TABLE).select("id,owner_id")
    .eq("processing_status", "processing")
    .lt("updated_at", cutoff)
    .limit(20);
  if (error) throw error;
  for (const asset of data || []) {
    await db.from(TABLE).update({
      processing_status: "ready",
      processing_progress: 0,
      processing_error: null,
      updated_at: new Date().toISOString()
    }).eq("id", asset.id).eq("owner_id", asset.owner_id).eq("processing_status", "processing");
    log("stale_asset_requeued", { asset_id: asset.id });
  }
}

async function persistResult(asset, status, detail) {
  const { data: latest, error: readError } = await db.from(TABLE)
    .select("metadata,media_metadata,thumbnail_path")
    .eq("id", asset.id).eq("owner_id", asset.owner_id).single();
  if (readError) throw readError;

  const oldMetadata = latest.metadata && typeof latest.metadata === "object" ? latest.metadata : {};
  const oldMedia = latest.media_metadata && typeof latest.media_metadata === "object" ? latest.media_metadata : {};
  const history = Array.isArray(oldMedia.processing_history) ? oldMedia.processing_history : [];
  const now = new Date().toISOString();
  const event = {
    type: "ffmpeg_transcoding",
    status,
    at: now,
    engine: "CrowRules Media Worker / FFmpeg",
    summary: status === "completed" ? "Original preserved; optimized media derivatives generated." : String(detail.error || "Processing failed").slice(0, 500)
  };
  const mediaMetadata = {
    ...oldMedia,
    transcoding: { ...detail, status, engine: "ffmpeg", processed_at: now },
    processing_history: [...history, event].slice(-8)
  };
  const update = {
    processing_status: status === "completed" ? "ready" : "failed",
    processing_progress: status === "completed" ? 100 : 0,
    processing_error: status === "completed" ? null : String(detail.error || "Processing failed").slice(0, 1000),
    media_metadata: mediaMetadata,
    updated_at: now
  };
  if (detail.derivatives) {
    update.metadata = {
      ...oldMetadata,
      derivatives: { ...(oldMetadata.derivatives || {}), ...detail.derivatives }
    };
  }
  if (detail.thumbnail_path && !latest.thumbnail_path) update.thumbnail_path = detail.thumbnail_path;
  if (detail.duration_seconds) update.duration_seconds = detail.duration_seconds;
  if (detail.width && detail.height) {
    update.width = detail.width;
    update.height = detail.height;
  }
  const { error } = await db.from(TABLE).update(update).eq("id", asset.id).eq("owner_id", asset.owner_id);
  if (error) throw error;
}

async function uploadDerivative(asset, localPath, key, contentType) {
  const storagePath = `${asset.owner_id}/derivatives/${asset.id}/${key}`;
  const bytes = await readFile(localPath);
  const { error } = await db.storage.from(BUCKET).upload(storagePath, bytes, {
    contentType, upsert: true, cacheControl: "31536000"
  });
  if (error) throw new Error("Derivative upload failed (" + key + "): " + error.message);
  return storagePath;
}

async function processAsset(asset) {
  if (asset.bucket_id !== BUCKET) throw new Error("Unsupported media bucket: " + asset.bucket_id);
  if (!safeId(asset.id) || !safeId(asset.owner_id) || !asset.storage_path) throw new Error("Invalid media asset ownership or storage path");
  if (Number(asset.size_bytes || 0) > MAX_BYTES) throw new Error("Media exceeds worker size limit");
  const { data: blob, error: downloadError } = await db.storage.from(BUCKET).download(asset.storage_path);
  if (downloadError || !blob) throw new Error("Could not download original: " + (downloadError?.message || "file unavailable"));
  if (blob.size <= 0 || blob.size > MAX_BYTES) throw new Error("Original media is empty or exceeds worker size limit");

  const dir = await mkdtemp(path.join(tmpdir(), "cr-media-"));
  const input = path.join(dir, "original");
  const derivatives = {};
  try {
    await writeFile(input, Buffer.from(await blob.arrayBuffer()));
    await updateProgress(asset, 10);
    const metadata = await probe(input);
    const streams = metadata.streams || [];
    const duration = Math.max(0, Number(metadata.format?.duration || 0));
    const video = streams.find(s => s.codec_type === "video");
    const audio = streams.find(s => s.codec_type === "audio");
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Media duration could not be validated");
    if (asset.asset_type === "audio" && !audio) throw new Error("No audio stream was detected");
    if (asset.asset_type === "video" && !video) throw new Error("No video stream was detected");
    if (asset.asset_type === "audio" && (!Number.isFinite(Number(audio.sample_rate)) || Number(audio.sample_rate) <= 0)) throw new Error("Audio sample rate could not be validated");

    const base = {
      source_bytes: blob.size,
      source_format: metadata.format?.format_name || null,
      source_duration_seconds: duration,
      duration_seconds: Math.max(1, Math.round(duration)),
      source_audio: audio ? { codec: audio.codec_name || null, sample_rate: Number(audio.sample_rate) || null, channels: Number(audio.channels) || null, bitrate: Number(audio.bit_rate) || null } : null,
      width: video?.width || null,
      height: video?.height || null,
      derivatives
    };

    if (asset.asset_type === "audio") {
      const output = path.join(dir, "normalized.mp3");
      await runFfmpeg([
        "-y", "-i", input, "-vn",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "48000",
        "-id3v2_version", "3", output
      ], duration, pct => updateProgress(asset, pct));
      await updateProgress(asset, 95);
      derivatives.normalized_audio = await uploadDerivative(asset, output, "normalized-audio.mp3", "audio/mpeg");
      base.audio_profile = { codec: "mp3", bitrate: "128 kbps", sample_rate: 48000, target_loudness_lufs: -16, true_peak_dbtp: -1.5, validated: true };
    } else {
      const sourceWidth = Number(video.width);
      const sourceHeight = Number(video.height);
      const heights = [...new Set([360, 720].filter(h => sourceHeight >= h))];
      if (!heights.length) heights.push(Math.max(2, even(sourceHeight)));
      for (const height of heights) {
        const width = even(sourceWidth * height / sourceHeight);
        const output = path.join(dir, `video-${height}p.mp4`);
        await runFfmpeg([
          "-y", "-i", input,
          "-map", "0:v:0", ...(audio ? ["-map", "0:a:0?"] : []),
          "-vf", `scale=${width}:${height},setsar=1`,
          "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
          ...(audio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"]),
          "-movflags", "+faststart", output
        ], duration, pct => updateProgress(asset, pct));
        derivatives[`video_${height}p`] = await uploadDerivative(asset, output, `video-${height}p.mp4`, "video/mp4");
      }
      const thumb = path.join(dir, "thumbnail.jpg");
      const seek = Math.min(3, Math.max(0, duration / 4));
      await execFileAsync("ffmpeg", [
        "-y", "-ss", String(seek), "-i", input, "-frames:v", "1",
        "-vf", "scale=640:-2", "-q:v", "3", thumb
      ], { timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
      derivatives.generated_thumbnail = await uploadDerivative(asset, thumb, "thumbnail-auto.jpg", "image/jpeg");
      base.video_profiles = heights.map(h => `${h}p`);
      base.thumbnail_path = derivatives.generated_thumbnail;
    }
    await persistResult(asset, "completed", base);
    log("asset_processed", { asset_id: asset.id, type: asset.asset_type, derivatives: Object.keys(derivatives) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function handleAsset(asset) {
  log("asset_claimed", { asset_id: asset.id, type: asset.asset_type });
  try {
    await processAsset(asset);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown media processing error";
    log("asset_failed", { asset_id: asset.id, error: message });
    try { await persistResult(asset, "failed", { error: message }); }
    catch (saveErr) { log("failure_state_write_error", { asset_id: asset.id, error: saveErr.message }); }
  }
}

async function main() {
  const runOnce = process.env.RUN_ONCE === "true";
  const maxJobs = Math.max(1, Math.min(50, Number(process.env.MAX_JOBS_PER_RUN || 5)));
  let processed = 0;
  const apiKeyKind = supabaseKey.startsWith("sb_secret_") ? "new_secret_key" :
    supabaseKey.startsWith("sb_publishable_") ? "publishable_key_misconfigured" :
    supabaseKey.startsWith("eyJ") ? "legacy_jwt_key" : "unrecognized_key_format";
  log("worker_started", { bucket: BUCKET, api_key_kind: apiKeyKind, poll_ms: POLL_MS, max_bytes: MAX_BYTES, run_once: runOnce, max_jobs: maxJobs });
  await recoverStale();
  while (!stopping) {
    if (runOnce && processed >= maxJobs) break;
    try {
      const asset = await claimNext();
      if (asset) {
        await handleAsset(asset);
        processed += 1;
      } else if (runOnce) {
        break;
      } else {
        await delay(POLL_MS);
      }
    } catch (err) {
      log("worker_loop_error", { error: err instanceof Error ? err.message : String(err) });
      if (runOnce) throw err;
      await delay(POLL_MS);
    }
  }
  log("worker_stopped", { processed, run_once: runOnce });
}

main().catch(err => { log("fatal", { error: err.message }); process.exitCode = 1; });
