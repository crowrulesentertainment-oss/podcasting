-- Phase 2.74 — prevent an authenticated caller from taking over another user's
-- live-presence session by reusing a known session UUID.
-- Candidate draft only. Apply only to a disposable database until separately approved.

create or replace function private.podcasting_touch_live_presence_impl(
  p_session_id uuid, p_role text, p_page_path text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_role text;
begin
  if p_session_id is null then
    raise exception 'Session ID is required' using errcode = '22023';
  end if;

  select case
    when m.user_id is null then 'guest'
    when lower(coalesce(m.role,'')) in ('creator','host','podcaster') then 'creator'
    else 'listener'
  end
  into v_role
  from (select auth.uid() as user_id) u
  left join public.members m on m.user_id = u.user_id;

  insert into private.podcasting_live_presence_sessions as existing
    (session_id, role, user_id, page_path, last_seen_at)
  values
    (p_session_id, v_role, auth.uid(), left(coalesce(p_page_path, '/'), 300), now())
  on conflict (session_id) do update
    set role = excluded.role,
        user_id = excluded.user_id,
        page_path = excluded.page_path,
        last_seen_at = now()
    where existing.user_id is not distinct from auth.uid();

  delete from private.podcasting_live_presence_sessions
  where last_seen_at < now() - interval '1 day';
end;
$function$;

create or replace function private.podcasting_touch_live_presence_impl(
  p_session_id uuid, p_role text, p_page_path text, p_country_code text
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_role text;
begin
  if p_session_id is null then
    raise exception 'Session ID is required' using errcode = '22023';
  end if;

  select case
    when m.user_id is null then 'guest'
    when lower(coalesce(m.role,'')) in ('creator','host','podcaster') then 'creator'
    else 'listener'
  end
  into v_role
  from (select auth.uid() as user_id) u
  left join public.members m on m.user_id = u.user_id;

  insert into private.podcasting_live_presence_sessions as existing
    (session_id, role, user_id, page_path, country_code, last_seen_at)
  values
    (p_session_id, v_role, auth.uid(),
     left(coalesce(p_page_path, '/'), 300),
     case when p_country_code ~ '^[A-Z]{2}$' then p_country_code else null end,
     now())
  on conflict (session_id) do update
    set role = excluded.role,
        user_id = excluded.user_id,
        page_path = excluded.page_path,
        country_code = coalesce(excluded.country_code, existing.country_code),
        last_seen_at = now()
    where existing.user_id is not distinct from auth.uid();

  delete from private.podcasting_live_presence_sessions
  where last_seen_at < now() - interval '1 day';
end;
$function$;
