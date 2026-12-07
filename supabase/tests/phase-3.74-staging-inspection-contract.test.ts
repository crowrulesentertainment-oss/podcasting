import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("Phase 3.73 inspection query pack remains read-only", async () => {
  const source = await Deno.readTextFile("docs/PHASE-3.73-READ-ONLY-STAGING-INSPECTION-QUERY-PACK.md");
  const blocks = [...source.matchAll(/```sql\s*([\s\S]*?)```/g)].map((match) => match[1]);
  assert(blocks.length >= 6, "expected SQL query sections");
  for (const block of blocks) {
    const withoutComments = block.replace(/^\s*--.*$/gm, "").trim();
    const statements = withoutComments.split(";").map((statement) => statement.trim()).filter(Boolean);
    for (const statement of statements) {
      assert(/^select\b/i.test(statement), `inspection query is not SELECT-only: ${statement.slice(0, 80)}`);
    }
  }
});

Deno.test("Phase 3.74 fixture exercises catalog, grants, RLS, and rollback gates", async () => {
  const sql = await Deno.readTextFile("supabase/tests/phase-3.74-staging-inspection-verification.sql");
  for (const expected of [
    "information_schema.columns",
    "pg_constraint",
    "pg_policies",
    "has_table_privilege",
    "has_function_privilege",
    "relrowsecurity",
    "request.jwt.claim.sub",
    "security invoker",
    "rollback"
  ]) assertStringIncludes(sql.toLowerCase(), expected.toLowerCase());
  assert(sql.trimEnd().endsWith("rollback;"), "fixture must finish by rolling back");
  assertEquals((sql.match(/create schema phase374/g) ?? []).length, 1);
});
