import { assert, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

const blueprint = await Deno.readTextFile("docs/PHASE-3.59-STAGING-IMPLEMENTATION-BLUEPRINT.md");
const sketch = await Deno.readTextFile("supabase/tests/phase-3.59-staging-sync-schema-design.sql");

Deno.test("Phase 3.59 keeps implementation staging-only and production gated", () => {
  assertStringIncludes(blueprint, "implementation remains NO-GO");
  assertStringIncludes(blueprint, "No production");
  assertStringIncludes(blueprint, "separate explicit approval");
  assertStringIncludes(sketch, "DESIGN SKETCH ONLY");
});

Deno.test("Phase 3.59 specifies isolated tables and verified-user ownership", () => {
  for (const name of [
    "private.cr_listener_collections",
    "private.cr_listener_collection_shows",
    "private.cr_listener_collection_operations",
    "auth.uid()",
    "SECURITY INVOKER",
    "WITH CHECK",
  ]) {
    assertStringIncludes(blueprint + sketch, name);
  }
});

Deno.test("Phase 3.59 covers endpoint ingress hardening and idempotency", () => {
  for (const term of [
    "OPTIONS",
    "CORS",
    "body bytes",
    "Rate limit",
    "operation ID",
    "request hash",
    "FOR UPDATE",
    "tombstone",
  ]) assertStringIncludes(blueprint, term);
  assert(!sketch.includes("CREATE TABLE"), "design sketch must not be executable migration SQL");
});
