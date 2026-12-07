import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.93 pins hosted Supabase work to the CrowRules organization", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.93-CROWRULES-ONLY-STAGING-STRATEGY.md");
  for (const marker of [
    "jnlvpisabaahpqsejaxz",
    "cevylpnoexugwgygvtgu",
    "CrowRules Entertainment",
    "Pro",
    "Riehle Family",
    "mezfougtbzbiuvthijpx",
    "NOT a staging target",
    "Do not create another Supabase project"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.93 requires disposable PostgreSQL for zero-cost authorization rehearsals", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.93-CROWRULES-ONLY-STAGING-STRATEGY.md");
  for (const marker of [
    "PostgreSQL 17",
    "GitHub Actions",
    "two-user RLS",
    "Storage path and owner isolation",
    "Realtime SELECT-policy visibility",
    "roll back or remove their fixture schemas",
    "synthetic identities and synthetic data only",
    "No hosted Supabase credentials",
    "No live Auth or Storage requests"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.93 preserves fail-closed hosted staging and production safeguards", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.93-CROWRULES-ONLY-STAGING-STRATEGY.md");
  for (const marker of [
    "exactly $0",
    "current project cost quote",
    "explicit user approval",
    "Production changes: NONE",
    "Hosted staging | BLOCKED",
    "No migrations applied",
    "No Edge Function deployment",
    "No notification delivery"
  ]) assertStringIncludes(doc, marker);
});
