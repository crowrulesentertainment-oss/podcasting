-- Phase 3.64 — disposable PostgreSQL rate-limit counter fixture.
-- CI-only synthetic schema. Never apply to a linked or hosted Supabase project.
\set ON_ERROR_STOP on
drop schema if exists phase364 cascade;
create schema phase364;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase364.rate_limit_buckets (
  principal_id uuid not null,
  bucket_key text not null check (bucket_key ~ '^[a-z0-9._:-]{1,64}$'),
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (principal_id,bucket_key,window_start)
);
create index rate_limit_buckets_window_idx on phase364.rate_limit_buckets(window_start);
alter table phase364.rate_limit_buckets enable row level security;

-- The backing counter is deliberately inaccessible to API roles. This narrowly
-- scoped private-schema definer function derives identity from auth.uid().
create function phase364.consume(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
) returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,phase364,auth
as $$
declare
  v_principal uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_reset_at timestamptz;
  v_count integer;
  v_inserted integer;
begin
  if v_principal is null then
    raise exception 'unauthenticated' using errcode='28000';
  end if;
  if p_bucket_key is null or p_bucket_key !~ '^[a-z0-9._:-]{1,64}$'
     or p_limit is null or p_limit < 1 or p_limit > 1000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid rate limit configuration' using errcode='22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );
  v_reset_at := v_window_start + make_interval(secs => p_window_seconds);

  insert into phase364.rate_limit_buckets(principal_id,bucket_key,window_start,request_count)
  values(v_principal,p_bucket_key,v_window_start,1)
  on conflict(principal_id,bucket_key,window_start)
  do update set request_count=phase364.rate_limit_buckets.request_count+1
    where phase364.rate_limit_buckets.request_count < p_limit
  returning request_count into v_inserted;

  if v_inserted is not null then
    return jsonb_build_object(
      'allowed',true,'remaining',p_limit-v_inserted,
      'reset_at',v_reset_at,'retry_after_seconds',0
    );
  end if;

  select request_count into v_count
    from phase364.rate_limit_buckets
    where principal_id=v_principal and bucket_key=p_bucket_key and window_start=v_window_start;

  return jsonb_build_object(
    'allowed',false,'remaining',0,'reset_at',v_reset_at,
    'retry_after_seconds',greatest(1,ceil(extract(epoch from (v_reset_at-clock_timestamp())))::integer)
  );
end
$$;

revoke all on schema phase364 from public,anon;
grant usage on schema phase364 to authenticated;
revoke all on phase364.rate_limit_buckets from public,anon,authenticated;
revoke all on function phase364.consume(text,integer,integer) from public,anon;
grant execute on function phase364.consume(text,integer,integer) to authenticated;

-- Test role and synthetic principals. auth.uid() is a CI shim, not JWT validation.
