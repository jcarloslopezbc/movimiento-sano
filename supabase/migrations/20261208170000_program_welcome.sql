-- Program welcome (odd/tasks/e14-wix-parity.md S2), after the Wix "INTRODUCCIÓN" step: a welcome
-- text and video per program and a "lo que necesitas" equipment list with optional product links
-- (https only). Staff edit them (the existing "programs: staff manage" policy and the one below);
-- students with an active enrollment in the program read them.

alter table public.programs
  add column welcome_md text check (char_length(welcome_md) <= 4000),
  add column welcome_video_id uuid references public.videos (id) on delete set null;

comment on column public.programs.welcome_md is 'Welcome text students read before starting (E14 S2), Markdown.';
comment on column public.programs.welcome_video_id is 'Welcome video (E14 S2).';

create table public.program_equipment (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  url text check (url ~ '^https://[^[:space:]]+$' and char_length(url) <= 500),
  position integer not null check (position >= 1),
  created_at timestamptz not null default now()
);

comment on table public.program_equipment is 'What a student needs for a program, with an optional product link (E14 S2).';

create index program_equipment_program_idx on public.program_equipment (program_id, position);

alter table public.program_equipment enable row level security;
revoke all on public.program_equipment from anon, authenticated;
grant select, insert, update, delete on public.program_equipment to authenticated;
create policy "program_equipment: staff manage" on public.program_equipment
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "program_equipment: enrolled students read" on public.program_equipment
  for select to authenticated using (public.has_active_enrollment(program_id));

-- The welcome video joins the videos a student may read: day videos she unlocked, demos and the
-- library (unchanged), plus the welcome video of a program she is enrolled in.
create or replace function public.video_readable(video uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.workout_days d where d.video_id = video and public.workout_day_unlocked(d.id))
    or (
      public.has_active_enrollment(null)
      and (
        exists (select 1 from public.exercises e where e.demo_video_id = video)
        or exists (select 1 from public.library_items l where l.video_id = video)
      )
    )
    or exists (select 1 from public.programs p where p.welcome_video_id = video and public.has_active_enrollment(p.id));
$$;
