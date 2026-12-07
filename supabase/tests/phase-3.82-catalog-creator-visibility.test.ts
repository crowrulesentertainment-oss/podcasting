import { assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.82 catalog, creator ownership, and profile privacy fixture", async () => {
 const sql = await Deno.readTextFile("supabase/tests/phase-3.82-catalog-creator-visibility.sql");
 for (const marker of [
  "create schema phase382",
  "podcast_public_or_owner",
  "episode_public_or_parent_owner",
  "profile_public_or_self",
  "security_invoker=true",
  "anonymous user saw draft show",
  "anonymous user saw private profile",
  "Alice could not see Bob published public show",
  "Alice saw Bob private draft show",
  "public catalog view exposed private production notes",
  "creator forged another owner on insert",
  "creator transferred show ownership",
  "Alice could not update own profile privacy",
  "rollback;"
 ]) assertStringIncludes(sql, marker);
});
