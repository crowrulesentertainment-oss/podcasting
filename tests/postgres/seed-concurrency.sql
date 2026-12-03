\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select public.cr_save_episode_draft(
  '00000000-0000-0000-0000-000000000001',
  '{"title":"Concurrency seed","description":"test","show_notes":"test","transcript":"","tags":[],"chapters":[]}'::jsonb,
  '2000-01-01T00:00:00Z'::timestamptz,
  0
);
commit;
