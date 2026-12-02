-- Phase 5.24: recurring community event series and reliable RSVP capacity enforcement.
alter table public.community_events
  add column if not exists recurrence_group_id uuid,
  add column if not exists recurrence_rule text not null default 'none';

alter table public.community_events
  drop constraint if exists community_events_recurrence_rule_check;
alter table public.community_events
  add constraint community_events_recurrence_rule_check
  check (recurrence_rule in ('none','weekly','monthly'));

alter table public.community_events
  drop constraint if exists community_events_capacity_positive_check;
alter table public.community_events
  add constraint community_events_capacity_positive_check
  check (capacity is null or capacity between 1 and 10000);

create index if not exists community_events_recurrence_group_idx
  on public.community_events(recurrence_group_id,starts_at)
  where recurrence_group_id is not null;

create or replace function private.enforce_community_event_capacity()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_capacity integer;
  v_status text;
  v_published boolean;
  v_starts_at timestamptz;
  v_count integer;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    raise exception 'You can only RSVP for your own account' using errcode='42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.event_id::text,0));

  select e.capacity,e.status,e.is_published,e.starts_at
    into v_capacity,v_status,v_published,v_starts_at
    from public.community_events e where e.id=new.event_id;

  if not found or v_status<>'published' or not v_published or v_starts_at<=now() then
    raise exception 'This event is not accepting RSVPs' using errcode='23514';
  end if;

  if new.response='going' and v_capacity is not null then
    select count(*)::integer into v_count
      from public.community_event_rsvps r
      where r.event_id=new.event_id and r.response='going'
        and r.user_id<>new.user_id;
    if v_count>=v_capacity then
      raise exception 'This event has reached its RSVP capacity' using errcode='23514';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.enforce_community_event_capacity() from public,anon,authenticated;
drop trigger if exists community_event_capacity_guard on public.community_event_rsvps;
create trigger community_event_capacity_guard
before insert or update of response,event_id,user_id on public.community_event_rsvps
for each row execute function private.enforce_community_event_capacity();
