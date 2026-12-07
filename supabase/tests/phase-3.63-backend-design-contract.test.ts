import { assertEquals } from "jsr:@std/assert";

const design = await Deno.readTextFile("docs/PHASE-3.63-SHARED-RATE-LIMITER-BACKEND-DESIGN.md");

function includes(value: string) {
  if (!design.includes(value)) throw new Error(`Expected Phase 3.63 design to include: ${value}`);
}

Deno.test("Phase 3.63 selects Postgres for the first authenticated quota without provisioning Redis", () => {
  includes("PostgreSQL atomic quota enforcement");
  includes("Redis-compatible storage is the scale-out option");
  includes("**NO-GO for production.**");
  includes("no backend provisioned");
});

Deno.test("Phase 3.63 keeps authenticated identity and quota mutation transaction-bound", () => {
  for (const term of [
    "auth.uid()",
    "SECURITY INVOKER",
    "same transaction",
    "Do not authorize based on",
    "request_count",
    "conditional upsert",
    "fail closed",
  ]) includes(term);
});

Deno.test("Phase 3.63 distinguishes per-user quota from perimeter protection", () => {
  includes("not a perimeter defense");
  includes("gateway/WAF/CDN");
  includes("Postgres still receives and processes the request");
  includes("independently of per-user limiting");
});

Deno.test("Phase 3.63 requires atomic Redis expiry and safe cutover if adopted later", () => {
  includes("single server-side script");
  includes("INCR followed by EXPIRE is not acceptable");
  includes("Do not run two independently authoritative counters");
});

Deno.test("Phase 3.63 preserves staging, cleanup, and operational approval gates", () => {
  for (const term of [
    "bounded batches",
    "load-test quota contention",
    "two authenticated users",
    "rollback",
    "No production schema",
    "Do not create a cron job, table, RPC, secret, or hosted resource",
  ]) includes(term);
  assertEquals(design.includes("CREATE TABLE"), false);
});
