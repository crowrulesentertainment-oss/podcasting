-- Phase 2.9 — editorial notification outbox
-- REVIEW ONLY: this migration is committed as source and is NOT applied to production.
-- Deploy only after staging validation and explicit production approval.

create table if not exists public.podcast_editorial_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null,
  episode_id uuid not null,
  recipient_user_id uuid not null,
  event_type text not null check (event_type in (
    'review_submitted','review_assigned','revision_requested','review_approved','review_rejected'
  )),
  title text not null,
  message text not null,
  dedupe_key text not null unique,
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','suppressed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists podcast_editorial_notification_outbox_ready_idx
  on public.podcast_editorial_notification_outbox(status,next_attempt_at,created_at);

-- Atomic final guard against duplicate notification inserts across reclaimed leases.
-- Existing rows without this metadata key are unaffected.
create unique index if not exists podcast_creator_notifications_editorial_outbox_uidx
  on public.podcast_creator_notifications ((metadata->>'editorial_outbox_id'))
  where metadata ? 'editorial_outbox_id';

alter table public.podcast_editorial_notification_outbox enable row level security;
revoke all on public.podcast_editorial_notification_outbox from anon, authenticated;
grant select,insert,update,delete on public.podcast_editorial_notification_outbox to service_role;

create or replace function public.podcast_editorial_notification_enqueue()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_episode_title text;
  v_recipient uuid;
  v_type text;
  v_title text;
  v_message text;
  v_key text;
begin
  select coalesce(e.title,'your episode') into v_episode_title
  from public.podcast_episodes e where e.id = new.episode_id;

  if tg_op = 'INSERT' then
    if new.reviewer_id is not null then
      v_recipient := new.reviewer_id;
      v_type := 'review_submitted';
      v_title := 'New episode review assigned';
      v_message := 'An episode is awaiting your editorial review: ' || v_episode_title;
      v_key := new.id::text || ':submitted:' || coalesce(new.submitted_version,1)::text || ':' || v_recipient::text;
      insert into public.podcast_editorial_notification_outbox
        (review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key)
      values (new.id,new.episode_id,v_recipient,v_type,v_title,v_message,v_key)
      on conflict (dedupe_key) do nothing;
    end if;
    return new;
  end if;

  -- Assignment and decision can be saved together by the admin workbench.
  -- Evaluate both transitions independently so neither event is lost.
  if new.reviewer_id is distinct from old.reviewer_id and new.reviewer_id is not null then
    v_recipient := new.reviewer_id;
    v_type := 'review_assigned';
    v_title := 'Editorial review assigned to you';
    v_message := 'You have been assigned to review: ' || v_episode_title;
    v_key := new.id::text || ':assigned:' || new.reviewer_id::text || ':' || new.updated_at::text;
    insert into public.podcast_editorial_notification_outbox
      (review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key)
    values (new.id,new.episode_id,v_recipient,v_type,v_title,v_message,v_key)
    on conflict (dedupe_key) do nothing;
  end if;

  if new.submitted_version is distinct from old.submitted_version and new.reviewer_id is not null then
    v_recipient := new.reviewer_id;
    v_type := 'review_submitted';
    v_title := 'Revised episode ready for review';
    v_message := 'A revised episode version is ready for your editorial review: ' || v_episode_title;
    v_key := new.id::text || ':resubmitted:' || new.submitted_version::text || ':' || new.reviewer_id::text;
    insert into public.podcast_editorial_notification_outbox
      (review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key)
    values (new.id,new.episode_id,v_recipient,v_type,v_title,v_message,v_key)
    on conflict (dedupe_key) do nothing;
  end if;

  if new.status is distinct from old.status and new.status in ('revision_requested','approved','rejected') then
    v_recipient := new.submitted_by;
    v_type := case new.status
      when 'revision_requested' then 'revision_requested'
      when 'approved' then 'review_approved'
      else 'review_rejected'
    end;
    v_title := case new.status
      when 'revision_requested' then 'Episode revisions requested'
      when 'approved' then 'Episode editorial review approved'
      else 'Episode editorial review declined'
    end;
    v_message := case new.status
      when 'revision_requested' then 'The editorial team requested revisions for: '
      when 'approved' then 'Your episode passed editorial review: '
      else 'The editorial team declined this review request for: '
    end || v_episode_title;
    v_key := new.id::text || ':' || new.status || ':' || coalesce(new.submitted_version,1)::text;
    if v_recipient is not null then
      insert into public.podcast_editorial_notification_outbox
        (review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key)
      values (new.id,new.episode_id,v_recipient,v_type,v_title,v_message,v_key)
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists podcast_editorial_notification_enqueue_insert on public.podcast_episode_editorial_reviews;
drop trigger if exists podcast_editorial_notification_enqueue_update on public.podcast_episode_editorial_reviews;

-- PostgreSQL does not allow INSERT OR UPDATE OF column_list in one trigger.
-- Keep insert and targeted-update events in separate triggers.
create trigger podcast_editorial_notification_enqueue_insert
after insert on public.podcast_episode_editorial_reviews
for each row execute function public.podcast_editorial_notification_enqueue();

create trigger podcast_editorial_notification_enqueue_update
after update of reviewer_id,status,submitted_version on public.podcast_episode_editorial_reviews
for each row execute function public.podcast_editorial_notification_enqueue();

revoke all on function public.podcast_editorial_notification_enqueue() from public, anon, authenticated;

comment on table public.podcast_editorial_notification_outbox is
  'Private server-only idempotent queue for editorial in-app notifications. No email delivery is performed by this outbox.';
