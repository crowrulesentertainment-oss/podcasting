\set ON_ERROR_STOP on
do $$
declare
  draft jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
  draft := public.cr_get_episode_draft('00000000-0000-0000-0000-000000000001');
  if (draft->>'version')::bigint <> 2 then
    raise exception 'Expected final draft version 2, received %', draft->>'version';
  end if;
  if draft->'payload'->>'title' <> 'Session A wins' then
    raise exception 'Stale concurrent writer overwrote the winning draft.';
  end if;
end
$$;
