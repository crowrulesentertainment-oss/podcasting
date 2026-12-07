import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { validateSupabaseDeploymentEnvironment } from "../../scripts/supabase-environment-guard.mjs";

const staging = {
  DEPLOYMENT_ENVIRONMENT: "staging",
  SUPABASE_URL: "https://stagingproject123456.supabase.co",
  SUPABASE_PROJECT_REF: "stagingproject123456",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_staging",
};

Deno.test("staging accepts only a matching non-production project", () => {
  assertEquals(
    validateSupabaseDeploymentEnvironment(staging),
    { environment: "staging", projectRef: "stagingproject123456" },
  );
});

Deno.test("staging rejects the known production project", () => {
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging,
    SUPABASE_URL: "https://cevylpnoexugwgygvtgu.supabase.co",
    SUPABASE_PROJECT_REF: "cevylpnoexugwgygvtgu",
  }), Error, "staging deployment cannot target the production project");
});

Deno.test("deployment refuses missing or mismatched project identity", () => {
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging, SUPABASE_PROJECT_REF: "differentprojectref123",
  }), Error, "does not match");
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging, DEPLOYMENT_ENVIRONMENT: undefined,
  }), Error, "must be explicitly set");
});

Deno.test("production is deny-by-default and requires explicit approval", () => {
  const production = {
    DEPLOYMENT_ENVIRONMENT: "production",
    SUPABASE_URL: "https://cevylpnoexugwgygvtgu.supabase.co",
    SUPABASE_PROJECT_REF: "cevylpnoexugwgygvtgu",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_production",
  };
  assertThrows(() => validateSupabaseDeploymentEnvironment(production), Error, "requires ALLOW_PRODUCTION_DEPLOYMENT=true");
  assertEquals(validateSupabaseDeploymentEnvironment({
    ...production, ALLOW_PRODUCTION_DEPLOYMENT: "true",
  }).environment, "production");
});

Deno.test("browser publishable key cannot be a secret or service-role key", () => {
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging, SUPABASE_PUBLISHABLE_KEY: "sb_secret_not_for_browser",
  }), Error, "secret key");
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging,
    SUPABASE_PUBLISHABLE_KEY: "legacy-service-role",
    SUPABASE_SERVICE_ROLE_KEY: "legacy-service-role",
  }), Error, "service-role key");
});

Deno.test("project URL must be canonical HTTPS without credentials", () => {
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging, SUPABASE_URL: "http://stagingproject123456.supabase.co",
  }), Error, "HTTPS");
  assertThrows(() => validateSupabaseDeploymentEnvironment({
    ...staging, SUPABASE_URL: "https://example.com",
  }), Error, "canonical");
});
