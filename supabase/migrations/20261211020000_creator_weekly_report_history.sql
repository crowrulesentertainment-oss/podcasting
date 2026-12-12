create table if not exists public.creator_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  week_end date not null,
  metrics jsonb not null default '{}'::jsonb,
  highlights jsonb not null default '{}'::jsonb,
  captured_at timestamptz not null default now(),
  constraint creator_weekly_reports_week_range check (week_end >= week_start),
  constraint creator_weekly_reports_user_week_unique unique (user_id, week_start)
);

alter table public.creator_weekly_reports enable row level security;

create policy "Creators can read their own weekly reports"
on public.creator_weekly_reports for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Creators can save their own weekly reports"
on public.creator_weekly_reports for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Creators can refresh their own weekly reports"
on public.creator_weekly_reports for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update on public.creator_weekly_reports to authenticated;
revoke all on public.creator_weekly_reports from anon, public;
