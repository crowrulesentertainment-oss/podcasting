import { assertEquals, assertStringIncludes, assertNotMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("Phase 3.78 preserves the countdown root and keeps the future homepage separate", async () => {
  const index = await Deno.readTextFile("index.html");
  const home = await Deno.readTextFile("home.html");
  assertStringIncludes(index, "CrowRules Podcasting — Coming December 10");
  assertStringIncludes(index, "December 10, 2026");
  assertStringIncludes(home, "CrowRules Podcasting — Every Voice Has a Place");
  assertNotMatch(index, /(?:location\.(?:href|replace|assign)|window\.open)\s*\([^)]*home\.html/i);
  assertNotMatch(index, /<meta[^>]+http-equiv=["']refresh["'][^>]+home\.html/i);
});

Deno.test("checked-in workflow does not publish Pages or consume Supabase secrets", async () => {
  const workflow = await Deno.readTextFile(".github/workflows/editorial-notification-contract.yml");
  assertNotMatch(workflow, /actions\/deploy-pages|upload-pages-artifact/i);
  assertNotMatch(workflow, /SUPABASE_(?:SERVICE_ROLE_KEY|SECRET_KEY|ACCESS_TOKEN)/i);
  assertEquals(workflow.includes("Run Phase 3.78 Pages deployment safety contract tests"), true);
});

Deno.test("Phase 3.78 audit explicitly records the limits of repository-only evidence", async () => {
  const report = await Deno.readTextFile("docs/PHASE-3.78-STATIC-PAGES-DEPLOYMENT-SAFETY-AUDIT.md");
  for (const marker of [
    "Live GitHub Pages settings: NOT VERIFIED",
    "GitHub Pages source setting",
    "Repository settings not inspected",
    "No repository settings were changed.",
    "Homepage activation: NOT AUTHORIZED / NOT PERFORMED."
  ]) assertStringIncludes(report, marker);
});
