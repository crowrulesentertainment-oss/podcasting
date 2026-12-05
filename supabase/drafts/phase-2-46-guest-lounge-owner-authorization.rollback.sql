-- Phase 2.46 rollback for the candidate Guest Lounge authorization draft.
-- Run only against the same disposable candidate schema used for the draft test.
begin;
drop trigger if exists guest_profile_owner_update_contract on public.podcast_guest_profiles;
drop trigger if exists guest_collaboration_owner_update_contract on public.podcast_guest_collaborations;
drop trigger if exists guest_recording_room_owner_update_contract on public.podcast_guest_recording_rooms;
drop function if exists private.enforce_guest_lounge_owner_update_contract();

drop policy if exists "Approved published guest profiles are public" on public.podcast_guest_profiles;
drop policy if exists "Approved guest profiles are public" on public.podcast_guest_profiles;
create policy "Approved guest profiles are public"
  on public.podcast_guest_profiles
  for select
  to anon, authenticated
  using (status = 'approved');
commit;
