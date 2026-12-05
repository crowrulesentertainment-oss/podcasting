-- Phase 2.46 candidate-only Guest Lounge authorization hardening.
-- Apply ONLY to a disposable schema-shaped candidate database after review.
-- This file is deliberately stored under supabase/drafts/, not migrations/.

begin;

-- Public discovery must require both approval and explicit publication.
drop policy if exists "Approved guest profiles are public" on public.podcast_guest_profiles;
create policy "Approved published guest profiles are public"
  on public.podcast_guest_profiles
  for select
  to anon, authenticated
  using (status = 'approved' and is_published = true);

create or replace function private.enforce_guest_lounge_owner_update_contract()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth, private
as $function$
declare
  actor uuid := auth.uid();
begin
  -- Branch before touching OLD/NEW fields because each trigger table has
  -- a different row type; SQL boolean short-circuiting is not guaranteed.
  if tg_table_name = 'podcast_guest_profiles' then
    if actor = old.user_id then
      if new.id is distinct from old.id
        or new.user_id is distinct from old.user_id
        or new.status is distinct from old.status
        or new.is_published is distinct from old.is_published
        or new.created_at is distinct from old.created_at then
        raise exception 'Guest profile ownership, approval, publication, and creation fields are platform-managed'
          using errcode = '42501';
      end if;
    end if;
    return new;
  elsif tg_table_name = 'podcast_guest_collaborations' then
    if actor = old.guest_user_id then
      if old.status <> 'invited'
        or new.status not in ('accepted', 'declined')
        or new.id is distinct from old.id
        or new.podcast_id is distinct from old.podcast_id
        or new.creator_user_id is distinct from old.creator_user_id
        or new.guest_user_id is distinct from old.guest_user_id
        or new.title is distinct from old.title
        or new.invitation_message is distinct from old.invitation_message
        or new.proposed_at is distinct from old.proposed_at
        or new.timezone is distinct from old.timezone
        or new.guest_instructions is distinct from old.guest_instructions
        or new.created_at is distinct from old.created_at then
        raise exception 'Guests may only accept or decline an outstanding invitation'
          using errcode = '42501';
      end if;
    end if;
    return new;
  elsif tg_table_name = 'podcast_guest_recording_rooms' then
    if actor = old.guest_user_id then
      if old.guest_ready is true
        or new.guest_ready is not true
        or new.id is distinct from old.id
        or new.collaboration_id is distinct from old.collaboration_id
        or new.podcast_id is distinct from old.podcast_id
        or new.creator_user_id is distinct from old.creator_user_id
        or new.guest_user_id is distinct from old.guest_user_id
        or new.episode_outline is distinct from old.episode_outline
        or new.guest_questions is distinct from old.guest_questions
        or new.recording_status is distinct from old.recording_status
        or new.creator_ready is distinct from old.creator_ready
        or new.created_at is distinct from old.created_at then
        raise exception 'Guests may only mark their own recording room ready once'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  return new;
end;
$function$;

drop trigger if exists guest_profile_owner_update_contract on public.podcast_guest_profiles;
create trigger guest_profile_owner_update_contract
  before update on public.podcast_guest_profiles
  for each row execute function private.enforce_guest_lounge_owner_update_contract();

drop trigger if exists guest_collaboration_owner_update_contract on public.podcast_guest_collaborations;
create trigger guest_collaboration_owner_update_contract
  before update on public.podcast_guest_collaborations
  for each row execute function private.enforce_guest_lounge_owner_update_contract();

drop trigger if exists guest_recording_room_owner_update_contract on public.podcast_guest_recording_rooms;
create trigger guest_recording_room_owner_update_contract
  before update on public.podcast_guest_recording_rooms
  for each row execute function private.enforce_guest_lounge_owner_update_contract();

commit;
