create table if not exists public.crowtinuous_ideas (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(title) between 8 and 140),
 description text not null check (char_length(description) between 20 and 2000),
 category text not null default 'Open conversation',
 submitter_user_id uuid references auth.users(id) on delete set null,
 submitter_name text,
 status text not null default 'pending' check (status in ('pending','approved','rejected','claimed','started')),
 moderation_note text,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 claimed_by_user_id uuid references auth.users(id) on delete set null,
 claimed_at timestamptz,
 linked_project_id uuid references public.neverending_projects(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists crowtinuous_ideas_public_idx on public.crowtinuous_ideas(status,created_at desc);
create index if not exists crowtinuous_ideas_submitter_idx on public.crowtinuous_ideas(submitter_user_id,created_at desc);
alter table public.crowtinuous_ideas enable row level security;
grant select,insert,update on public.crowtinuous_ideas to anon,authenticated;
drop policy if exists "Public can read approved Crowtinuous ideas" on public.crowtinuous_ideas;
create policy "Public can read approved Crowtinuous ideas" on public.crowtinuous_ideas for select to anon,authenticated using (status in ('approved','claimed','started'));
drop policy if exists "Submitters can read their own ideas" on public.crowtinuous_ideas;
create policy "Submitters can read their own ideas" on public.crowtinuous_ideas for select to authenticated using (submitter_user_id=(select auth.uid()));
drop policy if exists "Anyone can submit Crowtinuous ideas" on public.crowtinuous_ideas;
create policy "Anyone can submit Crowtinuous ideas" on public.crowtinuous_ideas for insert to anon,authenticated with check (status='pending' and claimed_by_user_id is null and reviewed_by is null and linked_project_id is null and (submitter_user_id is null or submitter_user_id=(select auth.uid())));
drop policy if exists "Moderators can manage ideas" on public.crowtinuous_ideas;
create policy "Moderators can manage ideas" on public.crowtinuous_ideas for all to authenticated using (exists(select 1 from public.members m where m.user_id=(select auth.uid()) and lower(m.role) in ('admin','administrator','moderator'))) with check (exists(select 1 from public.members m where m.user_id=(select auth.uid()) and lower(m.role) in ('admin','administrator','moderator')));
create or replace function public.crowtinuous_claim_idea(p_idea_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid(); v_creator boolean; v_idea public.crowtinuous_ideas%rowtype;
begin
 if v_user is null then raise exception 'Sign in with a creator account to claim a topic.'; end if;
 select exists(select 1 from public.creators c join public.members m on m.id=c.member_id where m.user_id=v_user and c.is_active=true) into v_creator;
 if not v_creator then raise exception 'An active creator profile is required to claim a topic.'; end if;
 update public.crowtinuous_ideas set status='claimed',claimed_by_user_id=v_user,claimed_at=now(),updated_at=now()
 where id=p_idea_id and status='approved' returning * into v_idea;
 if not found then raise exception 'This topic is no longer available to claim.'; end if;
 return jsonb_build_object('id',v_idea.id,'title',v_idea.title,'description',v_idea.description,'category',v_idea.category,'status',v_idea.status);
end $$;
revoke all on function public.crowtinuous_claim_idea(uuid) from public;
grant execute on function public.crowtinuous_claim_idea(uuid) to authenticated;
create or replace function public.crowtinuous_link_claimed_idea(p_idea_id uuid,p_project_id uuid)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if auth.uid() is null then raise exception 'Sign in required.'; end if;
 update public.crowtinuous_ideas i set linked_project_id=p_project_id,status='started',updated_at=now()
 where i.id=p_idea_id and i.claimed_by_user_id=auth.uid() and i.status='claimed'
 and exists(select 1 from public.neverending_projects p where p.id=p_project_id and p.owner_id=auth.uid());
 if not found then raise exception 'This claimed topic could not be linked to your new Crowtinuous project.'; end if;
 return true;
end $$;
revoke all on function public.crowtinuous_link_claimed_idea(uuid,uuid) from public;
grant execute on function public.crowtinuous_link_claimed_idea(uuid,uuid) to authenticated;
revoke select on public.crowtinuous_ideas from anon;
grant select(id,title,description,category,submitter_name,status,created_at,claimed_at) on public.crowtinuous_ideas to anon;
grant select on public.crowtinuous_ideas to authenticated;
