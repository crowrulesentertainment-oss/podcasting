(() => {
  const cfg = window.CR_CONFIG || {};
  if (!window.supabase || !cfg.supabaseUrl || !cfg.supabasePublishableKey) {
    console.error("CrowRules: Supabase client library or public configuration is missing.");
    return;
  }
  // One shared browser client per page; persisted sessions are used across pages on this origin.
  window.crSupabase = window.crSupabase || window.supabase.createClient(
    cfg.supabaseUrl,
    cfg.supabasePublishableKey,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
  );
})();