import { assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("Phase 3.76 environment package preserves isolation and cost approval gates", async () => {
  const report = await Deno.readTextFile("docs/PHASE-3.76-STAGING-ENVIRONMENT-DECISION-PACKAGE.md");
  for (const marker of [
    "Provisioning: NOT AUTHORIZED / NOT PERFORMED.",
    "No paid Supabase branch, paid project, or unapproved recurring service",
    "crowrules-podcasting-staging",
    "synthetic test data only",
    "staging deployment refuses the production project ref",
    "service-role key to bypass RLS",
    "Phase 3.73 SELECT-only inventory",
    "protected countdown landing page"
  ]) assertStringIncludes(report, marker);
});
