import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.83 Storage, Realtime RLS, and RPC authorization fixture", async () => {
 const sql = await Deno.readTextFile("supabase/tests/phase-3.83-storage-realtime-rpc.sql");
 for (const marker of [
  "create schema phase383",
  "storage_owner_read",
  "storage_owner_insert",
  "storage_owner_update",
  "storage_owner_delete",
  "realtime_event_owner_read",
  "security invoker",
  "revoke all on function phase383.get_my_private_record(uuid) from public, anon",
  "anonymous role read private storage objects",
  "Alice read Bob private storage object",
  "Alice uploaded into Bob storage folder",
  "RPC allowed caller to request Bob private record",
  "rollback;"
 ]) assertStringIncludes(sql, marker);
});
