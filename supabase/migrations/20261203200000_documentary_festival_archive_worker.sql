-- Phase 5.59: persistent server-side documentary archive handoffs.
alter table public.podcast_documentary_festival_archive_handoffs
  add column if not exists attempt_count integer not null default 0,
  add column if not exists max_attempts integer not null default 5,
  add column if not exists next_attempt_at timestamptz not null default now(),
  add column if not exists last_attempt_at timestamptz,
  add column if not exists worker_lease_until timestamptz,
  add column if not exists worker_id uuid,
  add column if not exists last_error_code text;

update public.podcast_documentary_festival_archive_handoffs
set next_attempt_at = coalesce(next_attempt_at, updated_at, created_at, now())
where next_attempt_at is null;

alter table public.podcast_documentary_festival_archive_handoffs
  drop constraint if exists podcast_documentary_festival_archive_handoffs_status_check;
alter table public.podcast_documentary_festival_archive_handoffs
  add constraint podcast_documentary_festival_archive_handoffs_status_check
  check (status = any (array[
    'awaiting_recording'::text,
    'ready_for_handoff'::text,
    'processing'::text,
    'handed_off'::text,
    'failed'::text,
    'cancelled'::text
  ]));
alter table public.podcast_documentary_festival_archive_handoffs
  add constraint podcast_documentary_festival_archive_handoffs_attempt_count_check
  check (attempt_count >= 0 and attempt_count <= 100),
  add constraint podcast_documentary_festival_archive_handoffs_max_attempts_check
  check (max_attempts between 1 and 10);

create index if not exists podcast_documentary_festival_archive_worker_due_idx
  on public.podcast_documentary_festival_archive_handoffs (next_attempt_at, created_at)
  where status in ('awaiting_recording','ready_for_handoff','failed','processing');

-- Correct the previous staff-scope predicate, which compared s.festival_id to itself.
drop policy if exists podcast_documentary_festival_archive_handoffs_manage
  on public.podcast_documentary_festival_archive_handoffs;
drop policy if exists podcast_documentary_festival_archive_handoffs_read
  on public.podcast_documentary_festival_archive_handoffs;

create policy podcast_documentary_festival_archive_handoffs_read
on public.podcast_documentary_festival_archive_handoffs
for select to authenticated
using (
  exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id = podcast_documentary_festival_archive_handoffs.festival_id
      and f.created_by = (select auth.uid())
  )
  or exists (
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id = podcast_documentary_festival_archive_handoffs.festival_id
      and s.user_id = (select auth.uid())
  )
);

create policy podcast_documentary_festival_archive_handoffs_manage
on public.podcast_documentary_festival_archive_handoffs
for all to authenticated
using (
  exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id = podcast_documentary_festival_archive_handoffs.festival_id
      and f.created_by = (select auth.uid())
  )
  or exists (
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id = podcast_documentary_festival_archive_handoffs.festival_id
      and s.user_id = (select auth.uid())
      and s.role in ('director','technical_director','producer','stage_manager')
  )
)
with check (
  exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id = podcast_documentary_festival_archive_handoffs.festival_id
      and f.created_by = (select auth.uid())
  )
  or exists (
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id = podcast_documentary_festival_archive_handoffs.festival_id
      and s.user_id = (select auth.uid())
      and s.role in ('director','technical_director','producer','stage_manager')
  )
);

-- Worker-owned state cannot be forged or reset by browser clients.
create schema if not exists private;
create or replace function private.guard_documentary_archive_worker_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('service_role','postgres') then
    if new.attempt_count is distinct from old.attempt_count
      or new.max_attempts is distinct from old.max_attempts
      or new.next_attempt_at is distinct from old.next_attempt_at
      or new.last_attempt_at is distinct from old.last_attempt_at
      or new.worker_lease_until is distinct from old.worker_lease_until
      or new.worker_id is distinct from old.worker_id
      or new.last_error_code is distinct from old.last_error_code
      or new.archive_bucket is distinct from old.archive_bucket
      or new.archive_path is distinct from old.archive_path
      or new.verified_size_bytes is distinct from old.verified_size_bytes
      or new.verified_etag is distinct from old.verified_etag
      or new.verification_method is distinct from old.verification_method
      or new.transferred_at is distinct from old.transferred_at
      or new.handed_off_by is distinct from old.handed_off_by
      or new.transfer_error is distinct from old.transfer_error
    then
      raise exception 'Archive worker fields are managed by the server-side archive worker';
    end if;
    if new.status is distinct from old.status
      and (new.status in ('processing','handed_off') or old.status = 'handed_off')
    then
      raise exception 'Archive processing and completion states are managed by the server-side archive worker';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_documentary_archive_worker_fields
  on public.podcast_documentary_festival_archive_handoffs;
create trigger guard_documentary_archive_worker_fields
before update on public.podcast_documentary_festival_archive_handoffs
for each row execute function private.guard_documentary_archive_worker_fields();
revoke all on function private.guard_documentary_archive_worker_fields() from public, anon, authenticated;

-- Dedicated server-to-server worker authentication. Only service_role can read this hash.
create table if not exists public.cr_documentary_archive_worker_auth (
  singleton boolean primary key default true check (singleton),
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  updated_at timestamptz not null default now()
);
alter table public.cr_documentary_archive_worker_auth enable row level security;
revoke all on table public.cr_documentary_archive_worker_auth from public, anon, authenticated;
grant select on table public.cr_documentary_archive_worker_auth to service_role;

do $$
declare
  worker_token text;
begin
  worker_token := encode(extensions.gen_random_bytes(32), 'hex');
  perform vault.create_secret(
    worker_token,
    'cr_documentary_archive_worker_token',
    'Private bearer token for the scheduled CrowRules documentary archive worker'
  );
  perform vault.create_secret(
    'https://cevylpnoexugwgygvtgu.supabase.co',
    'cr_documentary_archive_project_url',
    'Project URL used by the documentary archive worker cron job'
  );
  perform vault.create_secret(
    'sb_publishable_AdfM5y6RqvF3tbvEVzDZSg_JuGTQLD-',
    'cr_documentary_archive_publishable_key',
    'Publishable API key used only to reach the scheduled Edge Function gateway'
  );
  insert into public.cr_documentary_archive_worker_auth(singleton, token_hash, updated_at)
  values (
    true,
    encode(extensions.digest(convert_to(worker_token, 'UTF8'), 'sha256'), 'hex'),
    now()
  );
end;
$$;

select cron.schedule(
  'cr-documentary-archive-worker-59',
  '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_project_url')
        || '/functions/v1/cr-documentary-archive-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_publishable_key'),
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_worker_token')
      ),
      body := jsonb_build_object('source', 'supabase-cron'),
      timeout_milliseconds := 10000
    );
  $job$
);
