import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const [html, js] = await Promise.all([
  readFile(new URL("../../guest-lounge.html", import.meta.url), "utf8"),
  readFile(new URL("../../assets/js/guest-lounge.js", import.meta.url), "utf8")
]);

describe("Guest Lounge authorization and privacy contract", () => {
  it("keeps the workspace hidden until Supabase confirms an authenticated user", () => {
    assert.match(html, /data-guest-app hidden/);
    assert.match(html, /data-guest-signed-out hidden/);
    assert.match(js, /await supabase\.auth\.getUser\(\)/);
    assert.match(js, /if \(error \|\| !data\?\.user\)/);
    assert.match(js, /app\.hidden = true/);
  });

  it("loads each guest's profile and applications using the authenticated user ID", () => {
    assert.match(js, /from\("podcast_guest_profiles"\)[\s\S]*?\.eq\("user_id", user\.id\)/);
    assert.match(js, /from\("podcast_guest_applications"\)[\s\S]*?\.eq\("user_id", user\.id\)/);
    assert.match(js, /user_id: user\.id, contact_email: user\.email/);
  });

  it("scopes invitations, recording rooms, and host threads to the guest account", () => {
    for (const table of [
      "podcast_guest_collaborations",
      "podcast_guest_recording_rooms",
      "podcast_guest_threads"
    ]) {
      const escaped = table.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      assert.match(js, new RegExp('from\\("' + escaped + '"\\)[\\s\\S]*?\\.eq\\("guest_user_id", user\\.id\\)'));
    }
  });

  it("constrains invitation responses and readiness updates to the current guest", () => {
    assert.match(js, /\.eq\("id", id\)\.eq\("guest_user_id", user\.id\)\.eq\("status", "invited"\)/);
    assert.match(js, /\.update\(\{ guest_ready: true \}\)\.eq\("id", id\)\.eq\("guest_user_id", user\.id\)/);
  });

  it("only loads messages for threads already fetched through the guest-scoped thread query", () => {
    assert.match(js, /\.in\("thread_id", threads\.map\(\(thread\) => thread\.id\)\)/);
    assert.match(js, /thread_id: threadId, sender_id: user\.id, body:/);
    assert.match(js, /if \(thread\.status === "open"\)/);
  });

  it("does not request private audio, storage paths, or signed recording URLs", () => {
    for (const forbidden of [
      "audio_url", "createSignedUrl", "signedUrl", "storage.from(",
      "media_asset_id", "object_path", "bucket_id", "recording_url"
    ]) {
      assert.equal(js.includes(forbidden), false, `Guest Lounge client must not access ${forbidden}`);
    }
  });

  it("renders database-provided text as text rather than injecting HTML", () => {
    assert.match(js, /el\.textContent = value/);
    assert.equal(/\.innerHTML\s*=/.test(js), false);
    assert.equal(/insertAdjacentHTML\s*\(/.test(js), false);
  });

  it("submits new guest profiles as pending and not publicly published", () => {
    assert.match(js, /insert\(\{ \.\.\.payload, status: "pending", is_published: false \}\)/);
  });
});
