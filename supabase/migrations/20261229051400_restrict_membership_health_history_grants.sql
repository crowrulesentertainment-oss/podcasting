begin;
revoke all on table public.podcasting_membership_health_runs from public, anon, authenticated;
grant select, insert on table public.podcasting_membership_health_runs to authenticated;
commit;