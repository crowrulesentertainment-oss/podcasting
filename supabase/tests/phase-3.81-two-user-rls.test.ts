import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.81 disposable RLS fixture exercises two-user isolation", async () => {
 const sql = await Deno.readTextFile("supabase/tests/phase-3.81-two-user-rls.sql");
 for (const marker of [
  "create schema phase381",
  "alter table phase381.listener_collections enable row level security",
  "collections_owner_all",
  "collection_shows_parent_owner",
  "forged-owner insert unexpectedly succeeded",
  "owner transfer unexpectedly changed a row",
  "Alice updated Bob row",
  "Bob updated Alice row",
  "cross-owner child insert unexpectedly succeeded",
  "admin_events_active_admin_read",
  "active admin expected one admin event",
  "rollback;"
 ]) assertStringIncludes(sql, marker);
});

Deno.test("Phase 3.81 shell harness asserts fixture rollback", async () => {
 const script = await Deno.readTextFile("supabase/tests/phase-3.81-two-user-rls.sh");
 assertStringIncludes(script, "to_regnamespace('phase381') is null");
 assertStringIncludes(script, "psql -v ON_ERROR_STOP=1");
});
