import { assert, assertStringIncludes, assertNotMatch } from "jsr:@std/assert@1.0.14";

const read = (path: string) => Deno.readTextFileSync(new URL(path, import.meta.url));
const operations = read("../functions/podcast-editorial-notification-operations/index.ts");
const dashboard = read("../../assets/js/notification-operations.js");
const page = read("../../notification-operations.html");
const worker = read("../functions/podcast-editorial-notification-worker/index.ts");
const migration = read("../migrations/20261207000100_podcast_editorial_notification_outbox.sql");

Deno.test("operations endpoint uses an explicit exact-origin allowlist", () => {
  assertStringIncludes(operations, 'Deno.env.get("PODCAST_OPERATIONS_ALLOWED_ORIGINS")');
  assertStringIncludes(operations, "new URL(entry)");
  assertStringIncludes(operations, "parsed.origin !== entry");
  assertStringIncludes(operations, "allowedOrigins.has(origin)");
  assertStringIncludes(operations, '"origin_not_allowed"');
  assertStringIncludes(operations, '"cors_not_configured"');
  assertStringIncludes(operations, '"vary": "Origin"');
  assertNotMatch(operations, /"access-control-allow-origin": "\\*"/);
});

Deno.test("operations endpoint handles preflight and rejects unsupported methods", () => {
  assertStringIncludes(operations, 'req.method === "OPTIONS"');
  assertStringIncludes(operations, 'req.method !== "POST"');
  assertStringIncludes(operations, '"cache-control": "no-store"');
});

Deno.test("operations endpoint bounds request and authorization header sizes", () => {
  assertStringIncludes(operations, '"request_too_large"');
  assertStringIncludes(operations, "Number(contentLength) > 1024");
  assertStringIncludes(operations, "authHeader.length > 8192");
  assertStringIncludes(operations, '"request_header_too_large"');
});

Deno.test("operations endpoint verifies bearer token and active admin server-side", () => {
  assertStringIncludes(operations, 'req.headers.get("authorization")');
  assertStringIncludes(operations, 'db.auth.getUser(match[1])');
  assertStringIncludes(operations, '.from("cr_admins")');
  assertStringIncludes(operations, '.eq("is_active", true)');
  assertStringIncludes(operations, 'error: "forbidden"');
});

Deno.test("operations endpoint exposes only aggregate queue metrics", () => {
  assertStringIncludes(operations, 'const statuses = ["queued", "processing", "sent", "failed", "suppressed"] as const');
  assertStringIncludes(operations, '.eq("status", status)');
  assertStringIncludes(operations, 'select("id", { count: "exact", head: true })');
  assertStringIncludes(operations, "oldest_queued_age_seconds");
  assertStringIncludes(operations, "oldest_processing_lease_age_seconds");
  assertNotMatch(operations, /select\(["'](?:recipient_user_id|message|title|last_error)/);
  assertNotMatch(operations, /\.from\([^)]*\)\s*\.(?:insert|update|upsert|delete)\(/);
  assertNotMatch(operations, /functions\.invoke\(["']podcast-editorial-notification-worker/);
});

Deno.test("operations endpoint reports missing migration without fabricated metrics", () => {
  assertStringIncludes(operations, 'availability: "migration_pending"');
  assertStringIncludes(operations, "metrics: null");
  assertStringIncludes(dashboard, 'data.availability === "migration_pending"');
  assertStringIncludes(dashboard, "No queue counts are reported");
});

Deno.test("dashboard checks active admin and renders untrusted values as text", () => {
  assertStringIncludes(dashboard, 'supabase.auth.getSession()');
  assertStringIncludes(dashboard, '.from("cr_admins")');
  assertStringIncludes(dashboard, '.eq("is_active", true)');
  assertStringIncludes(dashboard, "item.textContent = String(value)");
  assertNotMatch(dashboard, /\.innerHTML\s*=/);
  assertNotMatch(dashboard, /\.from\([^)]*\)\s*\.(?:insert|update|upsert|delete)\(/);
});

Deno.test("dashboard remains read-only and communicates production approval boundary", () => {
  assertStringIncludes(page, "This dashboard is read-only");
  assertStringIncludes(page, "Production activation requires separate approval");
  assertStringIncludes(page, "data-ops-refresh");
  assertNotMatch(page, /data-ops-(?:retry|dispatch|delete|clear)/);
});

Deno.test("worker rejects weak configuration and bounds untrusted request headers", () => {
  assertStringIncludes(worker, "workerSecret.length < 32");
  assertStringIncludes(worker, "Number(contentLength) > 1024");
  assertStringIncludes(worker, "supplied.length > 4096");
  assertStringIncludes(worker, '"request_too_large"');
  assertStringIncludes(worker, '"request_header_too_large"');
});

Deno.test("worker credentials remain server-side and are never read from request body", () => {
  assertStringIncludes(worker, 'Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")');
  assertStringIncludes(worker, 'Deno.env.get("PODCAST_EDITORIAL_WORKER_SECRET")');
  assertStringIncludes(worker, 'req.headers.get("x-crowrules-editorial-secret")');
  assertNotMatch(worker, /req\.json\(\)/);
});

Deno.test("migration keeps outbox inaccessible to browser API roles", () => {
  assertStringIncludes(migration, "enable row level security");
  assertStringIncludes(migration, "revoke all on public.podcast_editorial_notification_outbox from anon, authenticated");
  assertStringIncludes(migration, "grant select,insert,update,delete on public.podcast_editorial_notification_outbox to service_role");
});
