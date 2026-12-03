/* Shared browser client. The publishable key is safe for browser use; RLS remains the security boundary. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const config = window.CR_CONFIG || {};
const url = config.supabaseUrl;
const key = config.supabasePublishableKey;
if (!url || !key) console.error("CrowRules Podcasting: Supabase browser configuration is missing.");
export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "crowrules-podcasting-auth" }
}) : null;
