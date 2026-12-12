create or replace function public.podcasting_live_visitor_heartbeat(
  p_visitor_id uuid,
  p_page_path text default '/'
)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  live_count integer;
  normalized_path text := left(coalesce(nullif(p_page_path, ''), '/'), 300);
begin
  if p_visitor_id is null then
    raise exception 'visitor id is required';
  end if;

  insert into public.podcasting_live_visitors(visitor_id, last_seen, page_path)
  values (p_visitor_id, now(), normalized_path)
  on conflict (visitor_id) do update
    set last_seen = excluded.last_seen,
        page_path = excluded.page_path;

  select count(*)::integer
    into live_count
    from public.podcasting_live_visitors
   where last_seen > now() - interval '90 seconds'
     and page_path = normalized_path;

  delete from public.podcasting_live_visitors
   where last_seen < now() - interval '1 day';

  return live_count;
end;
$function$;
