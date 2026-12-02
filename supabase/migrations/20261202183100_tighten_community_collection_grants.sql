-- Tighten default privileges inherited by the new public collection table.
revoke all on table public.community_collections from anon;
revoke truncate, references, trigger on table public.community_collections from authenticated;
