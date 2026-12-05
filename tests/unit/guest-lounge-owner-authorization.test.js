import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../../supabase/drafts/phase-2-46-guest-lounge-owner-authorization.sql", import.meta.url), "utf8");
const js = await readFile(new URL("../../assets/js/guest-lounge.js", import.meta.url), "utf8");

describe("Phase 2.46 Guest Lounge owner authorization candidate", () => {
  it("requires approval and explicit publication for public guest profile discovery", () => {
    assert.match(sql, /status = 'approved' and is_published = true/);
  });

  it("prevents guests from changing profile ownership, approval, or publication", () => {
    assert.match(sql, /new\.user_id is distinct from old\.user_id/);
    assert.match(sql, /new\.status is distinct from old\.status/);
    assert.match(sql, /new\.is_published is distinct from old\.is_published/);
  });

  it("limits a guest collaboration update to accepting or declining an outstanding invitation", () => {
    assert.match(sql, /old\.status <> 'invited'/);
    assert.match(sql, /new\.status not in \('accepted', 'declined'\)/);
    for (const field of ["podcast_id", "creator_user_id", "guest_user_id", "title", "invitation_message", "proposed_at", "timezone", "guest_instructions"]) {
      assert.match(sql, new RegExp("new\\." + field + " is distinct from old\\." + field));
    }
  });

  it("limits a guest recording-room update to a one-way ready acknowledgement", () => {
    assert.match(sql, /old\.guest_ready is true/);
    assert.match(sql, /new\.guest_ready is not true/);
    for (const field of ["collaboration_id", "podcast_id", "creator_user_id", "guest_user_id", "episode_outline", "guest_questions", "recording_status", "creator_ready"]) {
      assert.match(sql, new RegExp("new\\." + field + " is distinct from old\\." + field));
    }
  });

  it("uses invoker-context trigger logic and does not grant elevated execution", () => {
    assert.match(sql, /language plpgsql\s+set search_path = pg_catalog, public, auth, private/i);
    assert.doesNotMatch(sql, /security\s+definer/i);
    assert.match(sql, /errcode = '42501'/);
  });

  it("keeps client-side guest actions aligned with the server-side contract", () => {
    assert.match(js, /\.update\(\{ status: nextStatus \}\)/);
    assert.match(js, /\.update\(\{ guest_ready: true \}\)/);
  });
});
