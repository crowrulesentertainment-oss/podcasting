import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.86 contract workflow runs on scoped pushes and manual dispatch", async () => {
  const workflow = await Deno.readTextFile(".github/workflows/editorial-notification-contract.yml");
  const doc = await Deno.readTextFile("docs/PHASE-3.86-SECURITY-CONTRACT-CI-GATE.md");
  assertStringIncludes(workflow, "  push:");
  assertStringIncludes(workflow, "  workflow_dispatch:");
  assertStringIncludes(workflow, "docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md");
  assertStringIncludes(workflow, "supabase/tests/phase-3.85-security-object-reconciliation.test.ts");
  assertStringIncludes(workflow, "Run Phase 3.85 security object reconciliation contract tests");
  assertStringIncludes(doc, "Pages deployment was a separate workflow");
  assertStringIncludes(doc, "Live authorization remains NOT VERIFIED");
});
