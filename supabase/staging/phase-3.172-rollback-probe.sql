-- TEST FIXTURE ONLY — Phase 3.172 rollback fault injection.
-- Apply only after Phase 3.171 fixture in a disposable CI PostgreSQL database.
-- Never apply to Supabase staging or production.
create or replace function public.phase_3_172_reject_rollback_probe()
returns trigger language plpgsql as $$
begin
 if new.request->>'name'='ROLLBACK_PROBE' then
   raise exception 'phase_3_172_injected_ledger_failure' using errcode='P0001';
 end if;
 return new;
end $$;
create trigger phase_3_172_rollback_probe
before insert on public.cr_podcast_playlist_operations_v1
for each row execute function public.phase_3_172_reject_rollback_probe();
