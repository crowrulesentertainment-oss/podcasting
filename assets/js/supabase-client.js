/* Shared browser client. The publishable key is safe for browser use; RLS remains the security boundary. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const config = window.CR_CONFIG || {};
const url = config.supabaseUrl;
const key = config.supabasePublishableKey;
if (!url || !key) console.error("CrowRules Podcasting: Supabase browser configuration is missing.");
export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

// One client instance for both modern ES-module pages and audited legacy modules.
// Never call createClient again from feature modules.
if (supabase) {
  if (window.crSupabase && window.crSupabase !== supabase) {
    console.error("CrowRules: a second Supabase client was initialized; refusing to replace the existing global.");
  } else {
    window.crSupabase = supabase;
  }
}
