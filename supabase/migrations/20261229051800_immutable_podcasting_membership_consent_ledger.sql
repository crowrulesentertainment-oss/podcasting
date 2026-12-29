begin;

create table if not exists public.podcasting_membership_consent_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  recorded_at timestamptz not null default now(),
  client_asserted_at text,
  source text not null default 'signup',
  unique(user_id,terms_version)
);
alter table public.podcasting_membership_consent_ledger enable row level security;
revoke all on table public.podcasting_membership_consent_ledger from public,anon,authenticated,service_role;

create or replace function private.record_podcasting_membership_consent()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  accepted boolean;
  version_value text;
begin
  accepted := coalesce(new.raw_user_meta_data->>'terms_accepted','false')='true';
  version_value := nullif(btrim(new.raw_user_meta_data->>'terms_version'),'');
  if lower(coalesce(new.raw_user_meta_data->>'app',''))='podcasting'
     and accepted
     and version_value is not null then
    insert into public.podcasting_membership_consent_ledger(user_id,terms_version,client_asserted_at,source)
    values(new.id,version_value,new.raw_user_meta_data->>'terms_accepted_at','signup')
    on conflict(user_id,terms_version) do nothing;
  end if;
  return new;
end;
$function$;
revoke all on function private.record_podcasting_membership_consent() from public,anon,authenticated;

drop trigger if exists podcasting_record_membership_consent on auth.users;
create trigger podcasting_record_membership_consent
after insert on auth.users
for each row execute function private.record_podcasting_membership_consent();

create or replace function public.podcasting_admin_membership_health_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  actor uuid:=auth.uid();
  member_total integer:=0; active_total integer:=0; pending_total integer:=0; suspended_total integer:=0;
  creator_total integer:=0; listener_total integer:=0; terms_total integer:=0; terms_missing integer:=0;
  member_rls boolean:=false; member_profile_rls boolean:=false; listener_identity_rls boolean:=false; creator_profile_rls boolean:=false;
  creator_view_exists boolean:=false; dm_function_exists boolean:=false; dm_anon_blocked boolean:=false; dm_auth_allowed boolean:=false;
  suspension_job boolean:=false; auth_audit_available boolean:=false;
begin
  if actor is null or not exists(select 1 from public.cr_admins a where a.user_id=actor and a.is_active is true and lower(coalesce(a.role,'')) in ('admin','owner','super_admin')) then
    raise exception 'Active CrowRules administrator access is required.' using errcode='42501';
  end if;
  select count(*)::integer,
    count(*) filter(where lower(coalesce(status,''))='active')::integer,
    count(*) filter(where lower(coalesce(status,''))='pending')::integer,
    count(*) filter(where lower(coalesce(status,''))='suspended')::integer,
    count(*) filter(where lower(coalesce(role,'')) in ('creator','host'))::integer,
    count(*) filter(where lower(coalesce(role,'')) in ('listener','member'))::integer
  into member_total,active_total,pending_total,suspended_total,creator_total,listener_total
  from public.members;
  select count(*)::integer,
    count(*) filter(where not exists(select 1 from public.podcasting_membership_consent_ledger l where l.user_id=m.user_id))::integer
  into terms_total,terms_missing
  from public.members m where m.user_id is not null;
  select coalesce(bool_or(c.relrowsecurity),false) into member_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='members' and c.relkind='r';
  select coalesce(bool_or(c.relrowsecurity),false) into member_profile_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='podcast_member_profiles' and c.relkind='r';
  select coalesce(bool_or(c.relrowsecurity),false) into listener_identity_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='podcast_listener_identity' and c.relkind='r';
  select coalesce(bool_or(c.relrowsecurity),false) into creator_profile_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='creator_profiles' and c.relkind='r';
  creator_view_exists:=to_regclass('public.podcast_public_creator_profiles') is not null;
  dm_function_exists:=to_regprocedure('public.podcast_direct_message_directory(text)') is not null;
  if dm_function_exists then
    dm_anon_blocked:=not has_function_privilege('anon','public.podcast_direct_message_directory(text)','EXECUTE');
    dm_auth_allowed:=has_function_privilege('authenticated','public.podcast_direct_message_directory(text)','EXECUTE');
  end if;
  select exists(select 1 from cron.job where jobname='podcasting-reactivate-expired-member-suspensions' and active is true) into suspension_job;
  auth_audit_available:=to_regclass('auth.audit_log_entries') is not null;
  return jsonb_build_object(
    'generated_at',now(),
    'metrics',jsonb_build_object(
      'members',member_total,'active',active_total,'pending',pending_total,'suspended',suspended_total,
      'creators_and_hosts',creator_total,'listeners_and_members',listener_total,
      'accounts_with_consent_metadata',terms_total-terms_missing,'accounts_missing_consent_metadata',terms_missing
    ),
    'checks',jsonb_build_array(
      jsonb_build_object('key','members_rls','label','Member table row-level security','status',case when member_rls then 'pass' else 'fail' end,'detail',case when member_rls then 'RLS is enabled on the members table.' else 'RLS is not enabled on the members table.' end),
      jsonb_build_object('key','member_profiles_rls','label','Member profile row-level security','status',case when member_profile_rls then 'pass' else 'fail' end,'detail',case when member_profile_rls then 'RLS is enabled on podcast_member_profiles.' else 'RLS is not enabled on podcast_member_profiles.' end),
      jsonb_build_object('key','listener_identity_rls','label','Listener identity row-level security','status',case when listener_identity_rls then 'pass' else 'fail' end,'detail',case when listener_identity_rls then 'RLS is enabled on podcast_listener_identity.' else 'RLS is not enabled on podcast_listener_identity.' end),
      jsonb_build_object('key','creator_profiles_rls','label','Creator profile row-level security','status',case when creator_profile_rls then 'pass' else 'fail' end,'detail',case when creator_profile_rls then 'RLS is enabled on creator_profiles.' else 'RLS is not enabled on creator_profiles.' end),
      jsonb_build_object('key','creator_view','label','Public creator profile view','status',case when creator_view_exists then 'pass' else 'fail' end,'detail',case when creator_view_exists then 'Privacy-filtered creator profile view exists.' else 'Privacy-filtered creator profile view is missing.' end),
      jsonb_build_object('key','dm_directory','label','Direct-message directory permissions','status',case when dm_function_exists and dm_anon_blocked and dm_auth_allowed then 'pass' else 'fail' end,'detail',case when dm_function_exists and dm_anon_blocked and dm_auth_allowed then 'Anonymous access is blocked; authenticated member access is granted.' else 'Review the direct-message directory function and its grants.' end),
      jsonb_build_object('key','suspension_cron','label','Timed suspension reactivation','status',case when suspension_job then 'pass' else 'fail' end,'detail',case when suspension_job then 'Automatic reactivation job is active and scheduled every five minutes.' else 'Timed suspension reactivation cron job is missing or inactive.' end),
      jsonb_build_object('key','auth_audit','label','Supabase Auth audit log storage','status',case when auth_audit_available then 'pass' else 'manual' end,'detail',case when auth_audit_available then 'Auth audit log table is available for review.' else 'Database audit-log storage is not enabled or is not exposed to SQL. Check Authentication → Audit Logs in Supabase.' end),
      jsonb_build_object('key','consent_metadata','label','Immutable signup consent ledger','status',case when terms_missing=0 then 'pass' else 'warning' end,'detail',format('%s of %s linked member accounts have a server-recorded signup consent entry. Existing accounts were not retroactively backfilled.',terms_total-terms_missing,terms_total))
    )
  );
end;
$function$;
revoke all on function public.podcasting_admin_membership_health_snapshot() from public,anon;
grant execute on function public.podcasting_admin_membership_health_snapshot() to authenticated;
commit;