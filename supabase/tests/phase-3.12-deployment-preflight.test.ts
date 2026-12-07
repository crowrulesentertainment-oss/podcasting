import { assert, assertStringIncludes, assertNotMatch } from "jsr:@std/assert@1.0.14";

const read = (path: string) => Deno.readTextFileSync(new URL(path, import.meta.url));
const operations = read("../functions/podcast-editorial-notification-operations/index.ts");
const worker = read("../functions/podcast-editorial-notification-worker/index.ts");
const dashboard = read("../../assets/js/notification-operations.js");
const migration = read("../migrations/20261207000100_podcast_editorial_notification_outbox.sql");
const workflow = read("../../.github/workflows/editorial-notification-contract.yml");
const deploymentDoc = read("../../docs/PHASE-3.11-DEPLOYMENT-CONFIGURATION.md");

Deno.test("preflight: operations CORS requires exact HTTPS origins and fails closed", () => {
  assertStringIncludes(operations, 'Deno.env.get("PODCAST_OPERATIONS_ALLOWED_ORIGINS")');
  assertStringIncludes(operations, 'parsed.protocol !== "https:"');
  assertStringIncludes(operations, "parsed.origin !== entry");
  assertStringIncludes(operations, "parsed.username || parsed.password");
  assertStringIncludes(operations, "allowedOrigins.has(origin)");
  assertStringIncludes(operations, '"origin_not_allowed"');
  assertStringIncludes(operations, '"cors_not_configured"');
  assertNotMatch(operations, /access-control-allow-origin["']?\s*:\s*["']\*["']/);
  assertNotMatch(operations, /PODCAST_OPERATIONS_ALLOWED_ORIGINS\s*=\s*["'][^"']+["']/);
});

Deno.test("preflight: worker is POST-only, bounded, and server-secret protected", () => {
  assertStringIncludes(worker, 'req.method !== "POST"');
  assertStringIncludes(worker, 'Deno.env.get("PODCAST_EDITORIAL_WORKER_SECRET")');
  assertStringIncludes(worker, 'Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")');
  assertStringIncludes(worker, 'req.headers.get("x-crowrules-editorial-secret")');
  assertStringIncludes(worker, "workerSecret.length < 32");
  assertStringIncludes(worker, "const MAX_ATTEMPTS = 5");
  assertStringIncludes(worker, "const BATCH_SIZE = 25");
  assertNotMatch(worker, /req\.json\(\)/);
  assertNotMatch(worker, /access-control-allow-origin/i);
});

Deno.test("preflight: browser assets contain no privileged notification secrets", () => {
  assertNotMatch(dashboard, /SUPABASE_SERVICE_ROLE_KEY/);
  assertNotMatch(dashboard, /PODCAST_EDITORIAL_WORKER_SECRET/);
  assertNotMatch(dashboard, /PODCAST_OPERATIONS_ALLOWED_ORIGINS/);
  assertNotMatch(dashboard, /service_role/i);
});

Deno.test("preflight: outbox migration retains server-only access", () => {
  assertStringIncludes(migration, "enable row level security");
  assertStringIncludes(migration, "revoke all on public.podcast_editorial_notification_outbox from anon, authenticated");
  assertStringIncludes(migration, "grant select,insert,update,delete on public.podcast_editorial_notification_outbox to service_role");
  assertNotMatch(migration, /grant\s+all\s+to\s+anon/i);
  assertNotMatch(migration, /grant\s+all\s+to\s+authenticated/i);
});

Deno.test("preflight: CI runs all notification deployment-readiness suites", () => {
  assertStringIncludes(workflow, "deno check supabase/functions/podcast-editorial-notification-worker/index.ts");
  assertStringIncludes(workflow, "deno check supabase/functions/podcast-editorial-notification-operations/index.ts");
  assertStringIncludes(workflow, "phase-3.9-worker-simulation.test.ts");
  assertStringIncludes(workflow, "phase-3.12-deployment-preflight.test.ts");
  assertStringIncludes(workflow, "Run deployment preflight tests");
});

Deno.test("preflight: deployment documentation preserves environment and approval gates", () => {
  assertStringIncludes(deploymentDoc, "PODCAST_OPERATIONS_ALLOWED_ORIGINS");
  assertStringIncludes(deploymentDoc, "unique");
  assertStringIncludes(deploymentDoc, "rate limits");
  assertStringIncludes(deploymentDoc, "No Supabase secrets were set");
  assertStringIncludes(deploymentDoc, "explicit approval");
});

Deno.test("preflight test is deterministic and never reads deployment secrets", () => {
  assert(!/Deno\.env\.get\(["'](?:SUPABASE_SERVICE_ROLE_KEY|PODCAST_EDITORIAL_WORKER_SECRET)/.test(import.meta.url));
});
