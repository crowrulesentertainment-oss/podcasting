import { assert, assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.87 staging evidence package fails closed on identity, cost, and isolation", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.87-STAGING-EVIDENCE-READINESS.md");
  for (const marker of [
    "cevylpnoexugwgygvtgu",
    "quoted cost is zero",
    "do not query production as a substitute",
    "dedicated staging project",
    "synthetic test identities only",
    "NOT VERIFIED",
    "NOT RUN"
  ]) assertStringIncludes(doc, marker);
  assert(doc.includes("If the provider presents any nonzero cost or paid upgrade, stop"));
});

Deno.test("Phase 3.87 preserves ordered inventory, migration, and authorization gates", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.87-STAGING-EVIDENCE-READINESS.md");
  for (const marker of [
    "Gate A", "Gate B", "Gate C", "Gate D", "Gate E",
    "phase-3.84-read-only-staging-inventory.sql",
    "phase-3.84-staging-evidence-worksheet.md",
    "PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md",
    "Storage API", "Realtime private-channel authorization",
    "positive control", "affected-row count",
    "No production users", "Production schema, grants, policies, secrets, and activation"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.87 evidence manifest forbids credential and real-user-data leakage", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.87-STAGING-EVIDENCE-READINESS.md");
  for (const marker of [
    "Full Git commit SHA",
    "Never place passwords, access tokens, JWTs, API keys, connection strings, personal data",
    "Never use a real account",
    "No production users",
    "PASS / FAIL / NOT RUN / NOT VERIFIED"
  ]) assertStringIncludes(doc, marker);
});
