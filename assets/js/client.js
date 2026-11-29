import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.1?bundle";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

// Keep the established project-scoped session key shared with CrowRules apps.
const SHARED_AUTH_KEY = "sb-cevylpnoexugwgygvtgu-auth-token";

// Do not migrate an old app-specific refresh token into the shared session.
// A stale refresh token can cause repeated 400 refresh_token_not_found errors.
// Remove only the obsolete Podcasting-specific cache; never delete the shared
// session because other CrowRules workspaces may be using it.
try {
  localStorage.removeItem("crowrules-podcasting-auth");
  localStorage.removeItem("crowrules-podcasting-auth-code-verifier");
} catch (error) {
  console.warn("Podcasting legacy-session cleanup skipped:", error);
}

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    storage: window.localStorage,
    storageKey: SHARED_AUTH_KEY,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce"
  }
});

 
// Use a clean, non-persistent client for account creation. This prevents an
// expired shared refresh token from interfering with a new user's signup.
// A successful signup session is copied into the shared client by app.js.
export const signupSb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    flowType: "pkce"
  }
});
