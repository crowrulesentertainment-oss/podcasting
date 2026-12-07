import { assertStringIncludes, assertMatch } from "jsr:@std/assert@1";

Deno.test("Phase 3.84 read-only staging inventory covers authorization surfaces", async () => {
 const sql = await Deno.readTextFile("supabase/tests/phase-3.84-read-only-staging-inventory.sql");
 const doc = await Deno.readTextFile("docs/PHASE-3.84-STAGING-AUTHORIZATION-INSPECTION.md");
 for (const marker of [
  "begin transaction read only",
  "pg_policies",
  "role_table_grants",
  "security_invoker",
  "pg_get_functiondef",
  "rolbypassrls",
  "storage.buckets",
  "supabase_realtime",
  "rollback;"
 ]) assertStringIncludes(sql, marker);
 for (const marker of [
  "NOT VERIFIED",
  "Data API",
  "Realtime",
  "Storage",
  "production",
  "project ref",
  "read-only"
 ]) assertStringIncludes(doc, marker);
 assertMatch(sql, /transaction read only[\s\S]*rollback;/i);
});
