-- Public read access for published Podcasting homepage hero slides.
-- Writes are limited to the same private admin authorization helper used by
-- existing Podcasting administrator modules. No changes to existing policies.

create table if not exists public.podcasting_home_hero_slides (
  id uuid primary key default gen_random_uuid(),
  kicker text not null default 'CROWRULES PODCASTING',
  overline text not null default '',
  title text not null,
  description text not null default '',
  image_url text not null default '',
  primary_label text not null default '',
  primary_url text not null default '',
  secondary_label text not null default '',
  secondary_url text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.podcasting_home_hero_slides enable row level security;
grant select on public.podcasting_home_hero_slides to anon, authenticated;
grant insert, update, delete on public.podcasting_home_hero_slides to authenticated;

drop policy if exists "Published Podcasting hero slides are public" on public.podcasting_home_hero_slides;
create policy "Published Podcasting hero slides are public"
on public.podcasting_home_hero_slides for select
to anon, authenticated using (is_active = true);

drop policy if exists "Podcasting admins manage hero slides" on public.podcasting_home_hero_slides;
create policy "Podcasting admins manage hero slides"
on public.podcasting_home_hero_slides for all
to authenticated
using ((select private.crowrules_is_admin_impl()))
with check ((select private.crowrules_is_admin_impl()));

create index if not exists podcasting_home_hero_slides_public_order_idx
on public.podcasting_home_hero_slides (sort_order, created_at)
where is_active = true;

create or replace function public.podcasting_home_hero_slides_touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists podcasting_home_hero_slides_updated_at on public.podcasting_home_hero_slides;
create trigger podcasting_home_hero_slides_updated_at
before update on public.podcasting_home_hero_slides
for each row execute function public.podcasting_home_hero_slides_touch_updated_at();

comment on table public.podcasting_home_hero_slides is
'Editable homepage carousel content for CrowRules Podcasting. Public users can read active slides; existing verified platform admins can manage all slides.';
