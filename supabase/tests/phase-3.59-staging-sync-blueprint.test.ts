import { assertEquals } from "jsr:@std/assert";

const blueprint = await Deno.readTextFile("docs/PHASE-3.59-STAGING-IMPLEMENTATION-BLUEPRINT.md");
const sketch = await Deno.readTextFile("supabase/tests/phase-3.59-staging-sync-schema-design.sql");
const includes = (source: string, value: string) => {
  if (!source.includes(value)) throw new Error(`Expected content to include: ${value}`);
};

Deno.test("Phase 3.59 keeps implementation staging-only and production gated", () => {
  includes(blueprint, "implementation remains NO-GO");
  includes(blueprint, "**Production project:** untouched");
  includes(blueprint, "separate explicit approval");
  includes(sketch, "DESIGN SKETCH ONLY");
});

Deno.test("Phase 3.59 specifies isolated tables and verified-user ownership", () => {
  for (const name of [
    "private.cr_listener_collections",
    "private.cr_listener_collection_shows",
    "private.cr_listener_collection_operations",
    "auth.uid()",
    "SECURITY INVOKER",
    "WITH CHECK",
  ]) includes(blueprint + sketch, name);
});

Deno.test("Phase 3.59 covers endpoint ingress hardening and idempotency", () => {
  for (const term of [
    "OPTIONS", "CORS", "body bytes", "Rate limit", "operation ID",
    "request hash", "FOR UPDATE", "tombstone",
  ]) includes(blueprint, term);
  assertEquals(sketch.includes("CREATE TABLE"), false, "design sketch must not be executable migration SQL");
});
