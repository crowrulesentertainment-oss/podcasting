/* Public browser configuration only. Never place a Supabase service-role key here. */
window.CR_CONFIG = window.CR_CONFIG || {
  supabaseUrl: "https://cevylpnoexugwgygvtgu.supabase.co",
  // Add the existing project's publishable/anon key after verifying it in Supabase.
  // This is a public client key; database access must still be protected by RLS.
  supabaseAnonKey: ""
};