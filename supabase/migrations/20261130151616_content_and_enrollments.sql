-- Content model, minimal enrollments and drip unlock (docs/technical-spec.md §4.1, §4.2, §4.4, §5.2;
-- odd/tasks/e2-content.md S1-S3).
-- Students read published content of programs they are actively enrolled in, up to their current
-- block; coach and admin read and write everything. Payments and Stripe arrive with E3.

create type public.program_kind as enum ('annual_guide', 'core_sano', 'mujer_fuerte');
create type public.progression_rule as enum (
  'single_variable', 'fatigue_gate', 'technique_first', 'weekly_wave',
  'load_priority', 'volume_priority', 'deload');
create type public.training_environment as enum ('gym', 'home');
create type public.training_level as enum ('basic', 'intermediate', 'advanced');
create type public.intensity_type as enum ('rpe', 'rir', 'pct_rm');
create type public.goal_tag as enum ('strength', 'hypertrophy');
create type public.video_provider as enum ('bunny', 'youtube', 'loom');
create type public.library_category as enum ('hypopressive', 'mobility', 'core_girdle', 'therapeutic');
create type public.enrollment_status as enum ('pending', 'active', 'paused', 'expired', 'refunded');
create type public.enrollment_source as enum ('stripe', 'manual');

-- Keeps updated_at current on every update, whatever the client sends.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  provider public.video_provider not null,
  provider_id text not null check (provider_id <> ''),
  library_id text,
  title text not null check (title <> ''),
  duration_seconds integer check (duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_id)
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (title <> ''),
  kind public.program_kind not null,
  duration_weeks integer not null check (duration_weeks > 0),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Position uniqueness is deferred so the CMS can reorder (swap) rows inside one transaction.
create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  position smallint not null check (position between 1 and 12),
  title text not null check (title <> ''),
  quote text,
  goal_md text,
  guidelines_md text,
  rpe_min numeric(3, 1) check (rpe_min between 1 and 10),
  rpe_max numeric(3, 1) check (rpe_max between 1 and 10),
  rir_target smallint check (rir_target between 0 and 10),
  progression_rule public.progression_rule not null default 'single_variable',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (rpe_min <= rpe_max),
  unique (program_id, position) deferrable initially deferred
);

create table public.weeks (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.blocks (id) on delete cascade,
  position smallint not null check (position between 1 and 4),
  focus_md text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (block_id, position) deferrable initially deferred
);

create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  environment public.training_environment not null,
  level public.training_level not null,
  title text not null check (title <> ''),
  cover_weeks smallint not null check (cover_weeks > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workout_days (
  id uuid primary key default gen_random_uuid(),
  workout_template_id uuid not null references public.workout_templates (id) on delete cascade,
  week_from smallint not null check (week_from >= 1),
  week_to smallint not null,
  day_index smallint not null check (day_index between 1 and 5),
  title text not null check (title <> ''),
  video_id uuid references public.videos (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (week_from <= week_to)
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  demo_video_id uuid references public.videos (id) on delete set null,
  cues_md text,
  muscle_groups text[] not null default '{}',
  equipment text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- sets_scheme example: [{"reps":15,"load_hint":"50%"},{"reps":10,"count":3}].
create table public.day_exercises (
  id uuid primary key default gen_random_uuid(),
  workout_day_id uuid not null references public.workout_days (id) on delete cascade,
  position smallint not null check (position >= 1),
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  superset_group text,
  sets_scheme jsonb not null default '[]' check (jsonb_typeof(sets_scheme) = 'array'),
  rest_seconds integer check (rest_seconds >= 0),
  tempo text,
  intensity_type public.intensity_type,
  intensity_value numeric(5, 1),
  goal_tag public.goal_tag,
  requires_review boolean not null default false,
  notes_md text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workout_day_id, position) deferrable initially deferred
);

-- Maps each block to the routine weeks it uses (an 8-week routine spans 2 blocks):
-- block weeks 1-4 are routine weeks week_offset + 1 .. week_offset + 4.
create table public.block_templates (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.blocks (id) on delete cascade,
  workout_template_id uuid not null references public.workout_templates (id) on delete cascade,
  week_offset smallint not null default 0 check (week_offset >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (block_id, workout_template_id)
);

create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos (id) on delete restrict,
  category public.library_category not null,
  level public.training_level,
  body_zones text[] not null default '{}',
  conditions text[] not null default '{}',
  when_to_use_md text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Minimal enrollments: access window and drip override. Payments and Stripe events come in E3.
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete restrict,
  status public.enrollment_status not null default 'pending',
  starts_on date not null,
  ends_on date,
  source public.enrollment_source not null,
  stripe_ref text,
  unlock_offset smallint not null default 0 check (unlock_offset between -11 and 11),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

comment on column public.enrollments.unlock_offset is 'Coach override of the drip: blocks unlocked ahead of (or behind) the calendar.';

create index on public.blocks (program_id);
create index on public.weeks (block_id);
create index on public.workout_templates (program_id);
create index on public.workout_days (workout_template_id);
create index on public.workout_days (video_id);
create index on public.exercises (demo_video_id);
create index on public.day_exercises (workout_day_id);
create index on public.day_exercises (exercise_id);
create index on public.block_templates (block_id);
create index on public.block_templates (workout_template_id);
create index on public.library_items (video_id);
create index on public.enrollments (user_id);
create index on public.enrollments (program_id);

do $$
declare
  t text;
begin
  foreach t in array array[
    'videos', 'programs', 'blocks', 'weeks', 'workout_templates', 'workout_days', 'exercises',
    'day_exercises', 'block_templates', 'library_items', 'enrollments']
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- Drip (§5.2): current_block = floor(days since starts_on / 28) + 1, plus the coach override,
-- capped at 12 (0 means nothing unlocked yet, including before starts_on). Pure, so the UI can
-- show the same number.
create function public.enrollment_current_block(starts_on date, unlock_offset integer, today date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when today < starts_on then 0
    else greatest(0, least(12, (today - starts_on) / 28 + 1 + unlock_offset))
  end;
$$;

-- "Today" in the user's time zone (profiles.timezone), so access starts and ends at local midnight.
create function public.user_today(target uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
    (select timezone from public.profiles where user_id = target), 'America/Mexico_City'))::date;
$$;

-- Enrollments that grant access today: status active, inside their dates, program published.
create function public.active_enrollments(target uuid)
returns setof public.enrollments
language sql
stable
security definer
set search_path = ''
as $$
  select e.*
  from public.enrollments e
  join public.programs p on p.id = e.program_id
  where e.user_id = target
    and p.is_published
    and e.status = 'active'
    and e.starts_on <= public.user_today(target)
    and (e.ends_on is null or e.ends_on >= public.user_today(target));
$$;

create function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_role('coach') or public.has_role('admin');
$$;

-- True when the caller has an active enrollment in the program (any program when null).
create function public.has_active_enrollment(program uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.active_enrollments((select auth.uid()))
    where program is null or program_id = program
  );
$$;

-- §4.4: true when the block is within the user's current block. Students may only ask about
-- themselves; staff may ask about anyone.
create function public.block_unlocked(target uuid, block uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and target <> (select auth.uid()) and not public.is_staff() then
    return false;
  end if;
  return exists (
    select 1
    from public.blocks b
    join public.active_enrollments(target) e on e.program_id = b.program_id
    where b.id = block
      and b.position <= public.enrollment_current_block(e.starts_on, e.unlock_offset, public.user_today(target))
  );
end;
$$;

-- A routine day is readable when an unlocked block of the caller maps to one of its weeks.
create function public.workout_day_unlocked(day uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workout_days d
    join public.block_templates bt on bt.workout_template_id = d.workout_template_id
    where d.id = day
      and d.week_from <= bt.week_offset + 4
      and d.week_to > bt.week_offset
      and public.block_unlocked((select auth.uid()), bt.block_id)
  );
$$;

-- Privileges: no anonymous access. Signed-in users get table privileges; RLS limits students to
-- reading and staff to everything.
do $$
declare
  t text;
begin
  foreach t in array array[
    'videos', 'programs', 'blocks', 'weeks', 'workout_templates', 'workout_days', 'exercises',
    'day_exercises', 'block_templates', 'library_items', 'enrollments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "%s: staff manage" on public.%I for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()))',
      t, t);
  end loop;
end;
$$;

create policy "programs: enrolled students read" on public.programs
  for select to authenticated using (public.has_active_enrollment(id));
create policy "blocks: students read unlocked blocks" on public.blocks
  for select to authenticated using (public.block_unlocked((select auth.uid()), id));
create policy "weeks: students read weeks of unlocked blocks" on public.weeks
  for select to authenticated using (public.block_unlocked((select auth.uid()), block_id));
create policy "block_templates: students read mappings of unlocked blocks" on public.block_templates
  for select to authenticated using (public.block_unlocked((select auth.uid()), block_id));
create policy "workout_templates: enrolled students read" on public.workout_templates
  for select to authenticated using (public.has_active_enrollment(program_id));
create policy "workout_days: students read unlocked days" on public.workout_days
  for select to authenticated using (public.workout_day_unlocked(id));
create policy "day_exercises: students read exercises of unlocked days" on public.day_exercises
  for select to authenticated using (public.workout_day_unlocked(workout_day_id));
create policy "exercises: students with an active enrollment read" on public.exercises
  for select to authenticated using ((select public.has_active_enrollment(null)));
create policy "videos: students with an active enrollment read" on public.videos
  for select to authenticated using ((select public.has_active_enrollment(null)));
create policy "library_items: students with an active enrollment read" on public.library_items
  for select to authenticated using ((select public.has_active_enrollment(null)));
create policy "enrollments: students read their own" on public.enrollments
  for select to authenticated using (user_id = (select auth.uid()));

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.user_today(uuid) from public, anon, authenticated;
revoke execute on function public.active_enrollments(uuid) from public, anon, authenticated;
revoke execute on function public.enrollment_current_block(date, integer, date) from public, anon;
grant execute on function public.enrollment_current_block(date, integer, date) to authenticated;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;
revoke execute on function public.has_active_enrollment(uuid) from public, anon;
grant execute on function public.has_active_enrollment(uuid) to authenticated;
revoke execute on function public.block_unlocked(uuid, uuid) from public, anon;
grant execute on function public.block_unlocked(uuid, uuid) to authenticated;
revoke execute on function public.workout_day_unlocked(uuid) from public, anon;
grant execute on function public.workout_day_unlocked(uuid) to authenticated;
