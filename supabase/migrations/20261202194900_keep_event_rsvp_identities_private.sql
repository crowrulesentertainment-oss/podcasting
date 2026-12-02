-- Keep RSVP identities inaccessible to anonymous visitors; public visibility is for signed-in community members only.
drop policy if exists "Read own hosted or opted-in public RSVPs" on public.community_event_rsvps;
create policy "Members read own hosted or opted-in public RSVPs"
on public.community_event_rsvps for select to authenticated
using (
  user_id=(select auth.uid())
  or exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.host_id=(select auth.uid()))
  or (show_attendance=true and exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.status='published'
      and e.is_published=true and e.visibility='public'))
);
revoke all on table public.community_event_rsvps from anon;
