-- Publish shift and availability changes for RLS-filtered Supabase Postgres Changes subscriptions.
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='podcast_documentary_festival_crew_availability') then
   alter publication supabase_realtime add table public.podcast_documentary_festival_crew_availability;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='podcast_documentary_festival_crew_shifts') then
   alter publication supabase_realtime add table public.podcast_documentary_festival_crew_shifts;
  end if;
 end if;
end $$;
