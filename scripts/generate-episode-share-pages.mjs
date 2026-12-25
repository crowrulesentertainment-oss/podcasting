import fs from 'node:fs/promises';
import path from 'node:path';

const site = 'https://crowrulesentertainment-oss.github.io/podcasting';
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;
if (!base || !key) throw new Error('Supabase public API configuration is missing.');
const headers = { apikey: key, Authorization: 'Bearer ' + key };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validUrl = value => { try { const u = new URL(String(value || '')); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const ytId = value => {
  const raw = String(value || '').trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  try { const u = new URL(raw); const id = u.hostname === 'youtu.be' ? u.pathname.split('/').filter(Boolean)[0] : u.searchParams.get('v') || (u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || ''); return /^[\w-]{11}$/.test(id) ? id : ''; } catch { return ''; }
};
async function get(table, params) {
  const url = new URL('/rest/v1/' + table, base);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(table + ' request failed: ' + response.status + ' ' + await response.text());
  return response.json();
}
const episodes = await get('podcast_episodes', {
  select: 'id,podcast_id,title,description,artwork_url,thumbnail_url,video_url,youtube_video_id',
  status: 'eq.published', is_published: 'eq.true', is_active: 'eq.true', order: 'published_at.desc'
});
const shows = await get('podcasts', { select: 'id,title,artwork_url', status: 'eq.published' });
const showById = new Map(shows.map(show => [show.id, show]));
const shareRoot = path.join(process.cwd(), 'share');
await fs.mkdir(shareRoot, { recursive: true });
const active = new Set();
for (const episode of episodes) {
  if (!/^[0-9a-f-]{36}$/i.test(episode.id || '')) continue;
  const show = showById.get(episode.podcast_id) || {};
  const title = String(episode.title || 'CrowRules Podcasting Episode');
  const showTitle = String(show.title || 'CrowRules Podcasting');
  const description = String(episode.description || ('Listen to ' + title + ' from ' + showTitle + ' on CrowRules Podcasting.')).replace(/\s+/g, ' ').slice(0, 280);
  const videoId = ytId(episode.youtube_video_id || episode.video_url);
  const image = validUrl(episode.artwork_url) || validUrl(episode.thumbnail_url) ||
    (videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : '') ||
    validUrl(show.artwork_url) || site + '/assets/images/crowtinuous.png';
  const shareUrl = site + '/share/' + episode.id + '/';
  const destination = site + '/episode/?id=' + encodeURIComponent(episode.id);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${esc(showTitle)} · CrowRules Podcasting</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(shareUrl)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="CrowRules Podcasting">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(shareUrl)}"><meta property="og:image" content="${esc(image)}">
<meta property="og:image:secure_url" content="${esc(image)}"><meta property="og:image:alt" content="${esc(title)} episode artwork">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(destination)}">
</head><body style="margin:0;background:#09090d;color:#f7f3f4;font-family:system-ui,sans-serif;display:grid;min-height:100vh;place-items:center;text-align:center">
<main><p style="letter-spacing:.18em;color:#d7b27e;font-weight:800">CROWRULES PODCASTING</p><h1>${esc(title)}</h1><p>Opening your episode…</p><p><a style="color:#e7c18d" href="${esc(destination)}">Listen to this episode</a></p></main>
<script>location.replace(${JSON.stringify(destination)})</script></body></html>`;
  const dir = path.join(shareRoot, episode.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'index.html'), html);
  active.add(episode.id);
}
const entries = await fs.readdir(shareRoot, { withFileTypes: true });
for (const entry of entries) {
  if (entry.isDirectory() && /^[0-9a-f-]{36}$/i.test(entry.name) && !active.has(entry.name)) {
    await fs.rm(path.join(shareRoot, entry.name), { recursive: true, force: true });
  }
}
console.log('Generated ' + active.size + ' episode-specific social preview pages.');
