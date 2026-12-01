import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

// Use bounded CDN imports with an independent fallback so a stalled CDN
// cannot leave the entire application waiting on a static dependency.
async function importWithTimeout(url, timeoutMs = 6000) {
  let timer;
  try {
    return await Promise.race([
      import(url),
      new Promise((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("Supabase CDN timed out: " + url)), timeoutMs);
      })
    ]);
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

async function loadSupabaseModule() {
  const sources = [
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/+esm",
    "https://esm.sh/@supabase/supabase-js@2.119.1?bundle"
  ];
  let lastError;
  for (const source of sources) {
    try {
      const module = await importWithTimeout(source);
      if (typeof module.createClient !== "function") throw new Error("Supabase SDK did not export createClient.");
      return module;
    } catch (error) {
      lastError = error;
      console.warn("Supabase SDK source unavailable; trying fallback:", source, error);
    }
  }
  throw new Error("CrowRules Podcasting could not load its Supabase connection library. Check your connection and reload. " + (lastError?.message || ""));
}

const { createClient } = await loadSupabaseModule();

// Reuse clients across duplicate module URLs/loads in this browser tab.
// This prevents multiple GoTrueClient instances from sharing one auth key.
const registry = window.__CRP_SUPABASE_CLIENTS__ || (window.__CRP_SUPABASE_CLIENTS__ = {});

// Keep the established project-scoped session key shared with CrowRules apps.
const SHARED_AUTH_KEY = "sb-cevylpnoexugwgygvtgu-auth-token";

// Remove only obsolete Podcasting-specific cache entries. Never delete the
// shared CrowRules session because other workspaces may be using it.
try {
  localStorage.removeItem("crowrules-podcasting-auth");
  localStorage.removeItem("crowrules-podcasting-auth-code-verifier");
} catch (error) {
  console.warn("Podcasting legacy-session cleanup skipped:", error);
}

export const sb = registry.main || (registry.main = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      storage: window.localStorage,
      storageKey: SHARED_AUTH_KEY,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce"
    }
  }
));

// Signup gets an isolated, non-persistent auth client AND a distinct storage
// key. A successful signup session is copied to the main client by app.js.
export const signupSb = registry.signup || (registry.signup = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: false,
      storageKey: "crowrules-podcasting-signup-temp",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce"
    }
  }
));
