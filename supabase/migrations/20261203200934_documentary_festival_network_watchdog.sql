-- Phase 5.59: allow unattended network watchdog incidents.
alter table public.podcast_documentary_festival_network_incidents
  alter column reported_by drop not null,
  add column if not exists detected_by_worker boolean not null default false;

create index if not exists podcast_documentary_festival_network_incidents_open_watchdog_idx
  on public.podcast_documentary_festival_network_incidents (festival_id, studio_id, title, status)
  where status in ('open','investigating');
