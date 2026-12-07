import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.92 records the connected Pro organization and production project", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.92-ZERO-COST-ORGANIZATION-VERIFICATION.md");
  for (const marker of [
    "jnlvpisabaahpqsejaxz",
    "Organization plan | Pro",
    "cevylpnoexugwgygvtgu",
    "ACTIVE_HEALTHY",
    "Separate Free organization visible | NO"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.92 requires a separate verified Free organization and exact zero-dollar quote", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.92-ZERO-COST-ORGANIZATION-VERIFICATION.md");
  for (const marker of [
    "exact name and organization ID",
    "confirm the plan is Free",
    "Free-project quota eligibility",
    "exactly **$0**",
    "Stop if the organization identity, plan, quota, or quote is missing, nonzero, or ambiguous"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.92 does not authorize project creation or production changes", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.92-ZERO-COST-ORGANIZATION-VERIFICATION.md");
  for (const marker of [
    "Project creation is not authorized by this phase",
    "No project or branch was created",
    "No cost confirmation was accepted",
    "Production changes | NONE",
    "production project",
    "must never be used as staging"
  ]) assertStringIncludes(doc, marker);
});
