-- Phase 5.18: private member bookmark collections
create table if not exists public.community_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  description text not null default '' check (char_length(description) <= 200),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_collections_id_user_id_key unique (id, user_id)
);

create unique index if not exists community_collections_user_name_unique
  on public.community_collections (user_id, lower(btrim(name)));
create index if not exists community_collections_user_sort_idx
  on public.community_collections (user_id, sort_order, created_at);

alter table public.community_collections enable row level security;
grant select, insert, update, delete on public.community_collections to authenticated;

create policy "Members can read their own bookmark collections"
  on public.community_collections for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Members can create their own bookmark collections"
  on public.community_collections for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Members can update their own bookmark collections"
  on public.community_collections for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Members can delete their own bookmark collections"
  on public.community_collections for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.community_saves
  add column if not exists collection_id uuid;

alter table public.community_saves
  add constraint community_saves_collection_owner_fkey
  foreign key (collection_id, user_id)
  references public.community_collections (id, user_id)
  on delete set null (collection_id);

create index if not exists community_saves_collection_idx
  on public.community_saves (user_id, collection_id)
  where collection_id is not null;

grant update on public.community_saves to authenticated;
create policy "Members can move their own saves between collections"
  on public.community_saves for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
