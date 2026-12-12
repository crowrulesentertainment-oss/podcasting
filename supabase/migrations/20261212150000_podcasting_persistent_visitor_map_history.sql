create or replace function private.podcasting_admin_historical_map_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  payload jsonb;
begin
  if not exists (
    select 1
    from public.cr_admins a
    where a.user_id = (select auth.uid())
      and a.is_active = true
      and lower(a.role) in ('admin', 'owner', 'super_admin')
  ) then
    raise exception 'Administrator access required';
  end if;

  select jsonb_build_object(
    'total_clusters', count(*)::integer,
    'cities', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'city', l.city,
          'region', l.region,
          'country_code', l.country_code,
          'country_name', l.country_name,
          'latitude', l.latitude,
          'longitude', l.longitude,
          'sessions', coalesce(s.sessions, 0),
          'unique_visitors', coalesce(u.unique_visitors, 0)
        )
        order by coalesce(s.sessions, 0) desc, l.city
      ),
      '[]'::jsonb
    )
  )
  into payload
  from public.podcasting_visitor_locations l
  left join lateral (
    select count(distinct ds.session_id)::integer as sessions
    from public.podcasting_visitor_daily_sessions ds
    where ds.location_id = l.id
  ) s on true
  left join lateral (
    select count(distinct du.visitor_id)::integer as unique_visitors
    from public.podcasting_visitor_daily_uniques du
    where du.location_id = l.id
  ) u on true;

  return coalesce(payload, jsonb_build_object('total_clusters', 0, 'cities', '[]'::jsonb));
end;
$function$;

revoke all on function private.podcasting_admin_historical_map_impl() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.podcasting_admin_historical_map_impl() to authenticated;

create or replace function public.podcasting_admin_historical_map()
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.podcasting_admin_historical_map_impl();
$function$;

revoke all on function public.podcasting_admin_historical_map() from public, anon;
grant execute on function public.podcasting_admin_historical_map() to authenticated;
