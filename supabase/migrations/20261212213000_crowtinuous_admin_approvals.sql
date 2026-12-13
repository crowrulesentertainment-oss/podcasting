-- Allow authorized CrowRules control-room administrators to review Crowtinuous ideas.
-- The public NeverEnding board continues to expose approved content only.
drop policy if exists "CrowRules admins can read Crowtinuous ideas" on public.crowtinuous_ideas;
create policy "CrowRules admins can read Crowtinuous ideas"
on public.crowtinuous_ideas for select to authenticated
using (
 exists (
  select 1 from public.cr_admins a
  where a.user_id=(select auth.uid())
    and a.is_active=true
    and lower(a.role) in ('admin','owner','super_admin')
 )
);
drop policy if exists "CrowRules admins can review Crowtinuous ideas" on public.crowtinuous_ideas;
create policy "CrowRules admins can review Crowtinuous ideas"
on public.crowtinuous_ideas for update to authenticated
using (
 exists (
  select 1 from public.cr_admins a
  where a.user_id=(select auth.uid())
    and a.is_active=true
    and lower(a.role) in ('admin','owner','super_admin')
 )
)
with check (
 exists (
  select 1 from public.cr_admins a
  where a.user_id=(select auth.uid())
    and a.is_active=true
    and lower(a.role) in ('admin','owner','super_admin')
 )
);
