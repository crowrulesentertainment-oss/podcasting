\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
set local role authenticated;
do $$
begin
  begin
    perform public.cr_get_episode_draft('00000000-0000-0000-0000-000000000019');
    raise exception 'Inactive creator unexpectedly accessed episode draft.';
  exception when sqlstate '42501' then
    raise notice 'PASS: inactive creator denied.';
  end;
end
$$;
rollback;
