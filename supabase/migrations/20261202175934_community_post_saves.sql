-- Phase 5.13: allow members to save community feed posts.
-- Existing community_saves RLS policies remain unchanged and continue to
-- restrict reads, inserts, and deletes to the owning authenticated member.

alter table public.community_saves
  drop constraint if exists community_saves_item_type_check;

alter table public.community_saves
  add constraint community_saves_item_type_check
  check (item_type = any (array['people'::text,'projects'::text,'resources'::text,'posts'::text]));
