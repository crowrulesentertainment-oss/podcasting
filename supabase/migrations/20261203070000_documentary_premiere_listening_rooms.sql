create table if not exists public.podcast_community_documentary_premieres (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null unique references public.podcast_community_documentary_projects(id) on delete cascade,
 scheduled_for timestamptz not null,
 status text not null default 'scheduled' check(status in ('scheduled','live','ended','cancelled')),
 chat_open boolean not null default true,
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(scheduled_for > created_at - interval '1 day')
);
create index if not exists documentary_premieres_schedule_idx on public.podcast_community_documentary_premieres(status,scheduled_for);
alter table public.podcast_community_documentary_premieres enable row level security;
revoke all on public.podcast_community_documentary_premieres from public,anon,authenticated;
grant select on public.podcast_community_documentary_premieres to anon,authenticated;
grant insert on public.podcast_community_documentary_premieres to authenticated;
grant update(scheduled_for,status,chat_open,updated_at) on public.podcast_community_documentary_premieres to authenticated;
grant delete on public.podcast_community_documentary_premieres to authenticated;
create policy documentary_premiere_public_read on public.podcast_community_documentary_premieres for select to anon
using(exists(select 1 from public.podcast_community_documentary_projects d join public.podcast_community_circles c on c.id=d.circle_id where d.id=project_id and d.status='published' and d.visibility='public' and c.is_public=true));
create policy documentary_premiere_member_read on public.podcast_community_documentary_premieres for select to authenticated
using(exists(select 1 from public.podcast_community_documentary_projects d join public.podcast_community_circles c on c.id=d.circle_id where d.id=project_id and d.status='published' and ((d.visibility='public' and c.is_public=true) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=d.circle_id and m.member_id=(select auth.uid())) or d.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(d.circle_id))));
create policy documentary_premiere_insert on public.podcast_community_documentary_premieres for insert to authenticated
with check(created_by=(select auth.uid()) and exists(select 1 from public.podcast_community_documentary_projects d where d.id=project_id and d.status='published' and (d.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(d.circle_id))));
create policy documentary_premiere_update on public.podcast_community_documentary_premieres for update to authenticated
using(created_by=(select auth.uid()) or exists(select 1 from public.podcast_community_documentary_projects d where d.id=project_id and private.crowspace_is_circle_moderator_or_owner(d.circle_id)))
with check(created_by=(select auth.uid()) or exists(select 1 from public.podcast_community_documentary_projects d where d.id=project_id and private.crowspace_is_circle_moderator_or_owner(d.circle_id)));
create policy documentary_premiere_delete on public.podcast_community_documentary_premieres for delete to authenticated
using(created_by=(select auth.uid()) or exists(select 1 from public.podcast_community_documentary_projects d where d.id=project_id and private.crowspace_is_circle_moderator_or_owner(d.circle_id)));

create table if not exists public.podcast_community_documentary_premiere_comments (
 id uuid primary key default gen_random_uuid(),
 premiere_id uuid not null references public.podcast_community_documentary_premieres(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists documentary_premiere_comments_idx on public.podcast_community_documentary_premiere_comments(premiere_id,created_at);
alter table public.podcast_community_documentary_premiere_comments enable row level security;
revoke all on public.podcast_community_documentary_premiere_comments from public,anon,authenticated;
grant select on public.podcast_community_documentary_premiere_comments to anon,authenticated;
grant insert on public.podcast_community_documentary_premiere_comments to authenticated;
grant delete on public.podcast_community_documentary_premiere_comments to authenticated;
create policy documentary_premiere_comment_public_read on public.podcast_community_documentary_premiere_comments for select to anon
using(exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id join public.podcast_community_circles c on c.id=d.circle_id where p.id=premiere_id and d.status='published' and d.visibility='public' and c.is_public=true));
create policy documentary_premiere_comment_auth_read on public.podcast_community_documentary_premiere_comments for select to authenticated
using(exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id where p.id=premiere_id and d.status='published' and ((d.visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=d.circle_id and c.is_public=true)) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=d.circle_id and m.member_id=(select auth.uid())) or d.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(d.circle_id))));
create policy documentary_premiere_comment_insert on public.podcast_community_documentary_premiere_comments for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id where p.id=premiere_id and p.chat_open=true and p.status<>'cancelled' and d.status='published' and ((d.visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=d.circle_id and c.is_public=true)) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=d.circle_id and m.member_id=(select auth.uid())))));
create policy documentary_premiere_comment_delete on public.podcast_community_documentary_premiere_comments for delete to authenticated
using(user_id=(select auth.uid()) or exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id where p.id=premiere_id and private.crowspace_is_circle_moderator_or_owner(d.circle_id)));

create table if not exists public.podcast_community_documentary_premiere_reactions (
 id uuid primary key default gen_random_uuid(),
 premiere_id uuid not null references public.podcast_community_documentary_premieres(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null check(reaction in ('heart','clap','inspiring','wow')),
 created_at timestamptz not null default now(),
 unique(premiere_id,user_id,reaction)
);
create index if not exists documentary_premiere_reactions_idx on public.podcast_community_documentary_premiere_reactions(premiere_id);
alter table public.podcast_community_documentary_premiere_reactions enable row level security;
revoke all on public.podcast_community_documentary_premiere_reactions from public,anon,authenticated;
grant select on public.podcast_community_documentary_premiere_reactions to anon,authenticated;
grant insert,delete on public.podcast_community_documentary_premiere_reactions to authenticated;
create policy documentary_premiere_reaction_public_read on public.podcast_community_documentary_premiere_reactions for select to anon
using(exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id join public.podcast_community_circles c on c.id=d.circle_id where p.id=premiere_id and d.status='published' and d.visibility='public' and c.is_public=true));
create policy documentary_premiere_reaction_auth_read on public.podcast_community_documentary_premiere_reactions for select to authenticated
using(exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id where p.id=premiere_id and d.status='published' and ((d.visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=d.circle_id and c.is_public=true)) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=d.circle_id and m.member_id=(select auth.uid())) or d.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(d.circle_id))));
create policy documentary_premiere_reaction_insert on public.podcast_community_documentary_premiere_reactions for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.podcast_community_documentary_premieres p join public.podcast_community_documentary_projects d on d.id=p.project_id where p.id=premiere_id and p.status<>'cancelled' and d.status='published' and ((d.visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=d.circle_id and c.is_public=true)) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=d.circle_id and m.member_id=(select auth.uid())))));
create policy documentary_premiere_reaction_delete on public.podcast_community_documentary_premiere_reactions for delete to authenticated
using(user_id=(select auth.uid()));
