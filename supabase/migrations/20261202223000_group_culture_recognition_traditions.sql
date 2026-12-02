-- Phase 5.33: group culture, traditions, founding recognition and appreciation
create table if not exists public.podcast_community_circle_traditions (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 3 and 80),
 description text not null default '' check (char_length(description)<=500),
 cadence text not null default 'monthly' check (cadence in ('weekly','monthly','annual','one_time')),
 next_occurrence date,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists circle_traditions_active_idx on public.podcast_community_circle_traditions(circle_id,is_active,next_occurrence);
alter table public.podcast_community_circle_traditions enable row level security;
revoke all on public.podcast_community_circle_traditions from anon,authenticated;
grant select,insert,update,delete on public.podcast_community_circle_traditions to authenticated;
create policy "Circle members view traditions" on public.podcast_community_circle_traditions for select to authenticated using (private.crowspace_is_circle_member(circle_id));
create policy "Circle leaders create traditions" on public.podcast_community_circle_traditions for insert to authenticated with check (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy "Circle leaders update traditions" on public.podcast_community_circle_traditions for update to authenticated using (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id)) with check (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy "Circle leaders delete traditions" on public.podcast_community_circle_traditions for delete to authenticated using (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));
create unique index if not exists circle_member_of_month_once on public.podcast_community_circle_recognitions(circle_id,period_start) where recognition_type='member_of_month';

drop policy if exists "Circle leaders update traditions" on public.podcast_community_circle_traditions;
create policy "Circle leaders update traditions" on public.podcast_community_circle_traditions for update to authenticated using (private.crowspace_is_circle_moderator_or_owner(circle_id)) with check (private.crowspace_is_circle_moderator_or_owner(circle_id));
revoke update on public.podcast_community_circle_traditions from authenticated;
grant update(title,description,cadence,next_occurrence,is_active,updated_at) on public.podcast_community_circle_traditions to authenticated;
