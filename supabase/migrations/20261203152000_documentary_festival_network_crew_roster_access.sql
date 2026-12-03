-- Allow authenticated festival crew to see their own festival roster.
-- Membership lookup is isolated in the private schema and always bound to auth.uid().
create or replace function private.cr_is_festival_staff(_festival_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=_festival_id and s.user_id=(select auth.uid())); $$;
revoke all on function private.cr_is_festival_staff(uuid) from public, anon;
grant execute on function private.cr_is_festival_staff(uuid) to authenticated;
drop policy if exists "documentary_festival_staff_read" on public.podcast_documentary_festival_staff;
create policy "documentary_festival_staff_read" on public.podcast_documentary_festival_staff for select to authenticated using(
 user_id=(select auth.uid())
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or private.cr_is_festival_staff(festival_id)
);