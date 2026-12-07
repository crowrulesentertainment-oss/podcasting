import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.89 workflow has exactly one canonical push trigger", async () => {
  const workflow = await Deno.readTextFile(".github/workflows/editorial-notification-contract.yml");
  const pushKeys = workflow.split("\n").filter((line) => line === "  push:");
  assertEquals(pushKeys.length, 1);
  assertStringIncludes(workflow, "branches: [main]");
  assertStringIncludes(workflow, "  workflow_dispatch:");
});

Deno.test("Phase 3.89 workflow includes current security contract paths and test step", async () => {
  const workflow = await Deno.readTextFile(".github/workflows/editorial-notification-contract.yml");
  for (const marker of [
    "docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md",
    "supabase/tests/phase-3.85-security-object-reconciliation.test.ts",
    "docs/PHASE-3.86-SECURITY-CONTRACT-CI-GATE.md",
    "supabase/tests/phase-3.86-security-contract-ci-gate.test.ts",
    "docs/PHASE-3.87-STAGING-EVIDENCE-READINESS.md",
    "supabase/tests/phase-3.87-staging-evidence-readiness.test.ts",
    "docs/PHASE-3.88-STAGING-PROJECT-ONBOARDING.md",
    "supabase/tests/phase-3.88-staging-project-onboarding.test.ts",
    "docs/PHASE-3.89-CI-WORKFLOW-REPAIR.md",
    "supabase/tests/phase-3.89-ci-workflow-repair.test.ts",
    "deno test --allow-read supabase/tests/phase-3.89-ci-workflow-repair.test.ts"
  ]) assertStringIncludes(workflow, marker);
});
