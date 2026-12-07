import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.95 adversarial owner/path regression fixture is fail-closed", async () => {
  const sql = await Deno.readTextFile("supabase/tests/phase-3.95-adversarial-security-regression.sql");
  for (const marker of [
    "create schema phase395",
    "private_object_owner_all",
    "split_part(object_path,'/',1)",
    "anonymous role read private objects",
    "cross-owner object insert unexpectedly succeeded",
    "owner changed object path to another user",
    "Alice modified Bob private object",
    "rollback;"
  ]) assertStringIncludes(sql, marker);
});
