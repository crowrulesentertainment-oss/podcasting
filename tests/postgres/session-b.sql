\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  result jsonb;
begin
  begin
    result := public.cr_save_episode_draft(
      '00000000-0000-0000-0000-000000000001',
      '{"title":"Session B stale","description":"B","show_notes":"B","transcript":"","tags":[],"chapters":[]}'::jsonb,
      '2000-01-01T00:00:00Z'::timestamptz,
      1
    );
    raise exception 'Expected concurrent stale writer to fail with SQLSTATE 40001.';
  exception
    when sqlstate '40001' then
      raise notice 'EXPECTED_CONFLICT_40001';
  end;
end
$$;
commit;
