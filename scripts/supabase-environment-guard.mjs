const PRODUCTION_PROJECT_REF = "cevylpnoexugwgygvtgu";

function fail(message) {
  throw new Error(`Supabase deployment guard: ${message}`);
}

function projectRefFromUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail("SUPABASE_URL must be a valid HTTPS Supabase project URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    fail("SUPABASE_URL must use HTTPS and must not contain embedded credentials.");
  }
  const match = url.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/i);
  if (!match) fail("SUPABASE_URL must use the canonical <project-ref>.supabase.co host.");
  return match[1].toLowerCase();
}

/**
 * Validate an explicit deployment target without contacting Supabase.
 * Production remains deny-by-default and requires a separate approval flag.
 */
export function validateSupabaseDeploymentEnvironment(env) {
  const environment = env?.DEPLOYMENT_ENVIRONMENT;
  if (environment !== "staging" && environment !== "production") {
    fail("DEPLOYMENT_ENVIRONMENT must be explicitly set to staging or production.");
  }

  const projectRef = projectRefFromUrl(env.SUPABASE_URL ?? "");
  if (env.SUPABASE_PROJECT_REF !== projectRef) {
    fail("SUPABASE_PROJECT_REF does not match the project ref parsed from SUPABASE_URL.");
  }

  const productionRef = env.SUPABASE_PRODUCTION_PROJECT_REF ?? PRODUCTION_PROJECT_REF;
  if (projectRef === productionRef && environment !== "production") {
    fail("staging deployment cannot target the production project.");
  }
  if (environment === "production") {
    if (projectRef !== productionRef) {
      fail("production deployment must target the configured production project ref.");
    }
    if (env.ALLOW_PRODUCTION_DEPLOYMENT !== "true") {
      fail("production deployment requires ALLOW_PRODUCTION_DEPLOYMENT=true after explicit approval.");
    }
  } else if (projectRef === productionRef) {
    fail("staging deployment cannot target production.");
  }

  const publicKey = env.SUPABASE_PUBLISHABLE_KEY ?? "";
  if (!publicKey) fail("SUPABASE_PUBLISHABLE_KEY is required.");
  if (publicKey.startsWith("sb_secret_")) {
    fail("a secret key cannot be used as the browser publishable key.");
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY && publicKey === env.SUPABASE_SERVICE_ROLE_KEY) {
    fail("the service-role key must never be used as the browser publishable key.");
  }

  return Object.freeze({ environment, projectRef });
}
