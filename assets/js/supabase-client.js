import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const config = window.CROWRULES_CONFIG;
if (!config?.supabaseUrl || !config?.supabasePublishableKey) {
  throw new Error("CrowRules Supabase public configuration is missing.");
}

const clientKey = "__crowRulesSupabaseClient";
if (!window[clientKey]) {
  window[clientKey] = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce"
    }
  });
}

export const supabase = window[clientKey];