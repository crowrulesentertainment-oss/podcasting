begin;

create or replace function private.podcasting_reactivate_expired_member_suspensions()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  affected integer := 0;
begin
  update public.members
     set status = 'Active',
         suspension_reason = null,
         suspended_by = null,
         suspended_until = null,
         updated_at = now()
   where status = 'Suspended'
     and suspended_until is not null
     and suspended_until <= now();

  get diagnostics affected = row_count;
  return affected;
end;
$function$;

revoke all on function private.podcasting_reactivate_expired_member_suspensions() from public, anon, authenticated;

do $schedule$
declare
  existing_job integer;
begin
  select jobid into existing_job
    from cron.job
   where jobname = 'podcasting-reactivate-expired-member-suspensions'
   limit 1;

  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;

  perform cron.schedule(
    'podcasting-reactivate-expired-member-suspensions',
    '*/5 * * * *',
    'select private.podcasting_reactivate_expired_member_suspensions();'
  );
end;
$schedule$;

commit;
