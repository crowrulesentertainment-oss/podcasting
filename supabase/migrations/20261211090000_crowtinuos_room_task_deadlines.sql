alter table public.crowtinuos_scenes
  add column if not exists due_at timestamptz;

create index if not exists crowtinuos_scenes_project_due_idx
  on public.crowtinuos_scenes (project_id, due_at)
  where due_at is not null;

comment on column public.crowtinuos_scenes.due_at is
  'Optional production task deadline for a Crowtinuos scene or room assignment.';
