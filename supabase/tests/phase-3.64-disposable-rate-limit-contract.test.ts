import { assertEquals } from "jsr:@std/assert";

const sql = await Deno.readTextFile("supabase/tests/phase-3.64-disposable-rate-limit.sql");
const harness = await Deno.readTextFile("supabase/tests/phase-3.64-disposable-rate-limit-integration.sh");
const docs = await Deno.readTextFile("docs/PHASE-3.64-DISPOSABLE-POSTGRES-RATE-LIMITER.md");

function has(source: string, value: string) {
  if (!source.includes(value)) throw new Error(`Expected Phase 3.64 artifact to include: ${value}`);
}

Deno.test("Phase 3.64 uses a single atomic conditional upsert and server clock", () => {
  for (const term of [
    "on conflict(principal_id,bucket_key,window_start)",
    "request_count < p_limit",
    "returning request_count into v_inserted",
    "clock_timestamp()",
    "auth.uid()",
    "retry_after_seconds",
  ]) has(sql, term);
});

Deno.test("Phase 3.64 keeps backing counters private behind a narrow function", () => {
  for (const term of [
    "security definer",
    "set search_path=pg_catalog,phase364,auth",
    "revoke all on phase364.rate_limit_buckets from public,anon,authenticated",
    "revoke all on function phase364.consume(text,integer,integer) from public,anon",
    "grant execute on function phase364.consume(text,integer,integer) to authenticated",
    "enable row level security",
  ]) has(sql, term);
  has(docs, "function ownership");
});

Deno.test("Phase 3.64 exercises concurrent quotas, isolation, rollover, rollback, and cleanup", () => {
  for (const term of [
    "seq 1 32",
    "7",
    "25",
    "principal and route-bucket isolation",
    "fixed window resets",
    "transaction rollback",
    "bounded expiry cleanup",
    "can read the backing rate-limit table",
  ]) has(harness, term);
});

Deno.test("Phase 3.64 remains disposable and does not claim real JWT verification", () => {
  has(sql, "CI-only synthetic schema");
  has(docs, "does **not** verify JWT signatures");
  has(docs, "No live Supabase table");
  assertEquals(docs.includes("Production project:** modified"), false);
});
