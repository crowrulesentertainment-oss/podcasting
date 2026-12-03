\set ON_ERROR_STOP on
begin;
-- Supabase/PostgREST's modern request.jwt.claims JSON representation.
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","aud":"authenticated"}',
  true
);
set local role authenticated;
do $$
begin
  if auth.uid() <> '00000000-0000-0000-0000-000000000002'::uuid then
    raise exception 'auth.uid() did not resolve sub from request.jwt.claims.';
  end if;
end
$$;
reset role;

-- Legacy individual subject claim remains supported when present.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}',true
);
set local role authenticated;
do $$
begin
  if auth.uid() <> '00000000-0000-0000-0000-000000000003'::uuid then
    raise exception 'Legacy request.jwt.claim.sub must take precedence when supplied.';
  end if;
end
$$;
reset role;

-- Anonymous claims without a subject must resolve to NULL.
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
do $$
begin
  if auth.uid() is not null then
    raise exception 'Anonymous claims unexpectedly resolved a user UUID.';
  end if;
end
$$;
rollback;
