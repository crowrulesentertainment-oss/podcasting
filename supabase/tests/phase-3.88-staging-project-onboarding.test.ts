import { assert, assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.88 identifies the connected production organization and blocks paid staging", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.88-STAGING-PROJECT-ONBOARDING.md");
  for (const marker of [
    "jnlvpisabaahpqsejaxz",
    "cevylpnoexugwgygvtgu",
    "Organization plan: **Pro**",
    "approximately **$10/month**",
    "Do not create staging in the existing Pro organization",
    "Do not change the existing organization's subscription plan",
    "NOT CREATED"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.88 requires a separate Free organization and an exact zero-dollar quote", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.88-STAGING-PROJECT-ONBOARDING.md");
  for (const marker of [
    "separate Supabase **Free-plan organization**",
    "two active Free projects",
    "Exact new organization name and ID are captured.",
    "current project cost quote",
    "exactly **$0**",
    "If the quote is nonzero, unavailable, or ambiguous, stop",
    "crowrules-podcasting-staging"
  ]) assertStringIncludes(doc, marker);
});

Deno.test("Phase 3.88 keeps hosted security tests and production separate from onboarding", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.88-STAGING-PROJECT-ONBOARDING.md");
  for (const marker of [
    "Do not apply migrations",
    "Do not apply migrations or run hosted authorization tests during onboarding.",
    "synthetic users/data only",
    "Production changes | NONE",
    "does not authorize creating a project in the current Pro organization"
  ]) assertStringIncludes(doc, marker);
});
