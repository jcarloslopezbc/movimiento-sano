-- Gradual publishing (odd/tasks/e27-strength-launch.md S6). Weeks of a block and routine versions
-- are published one by one: the content of a week or version that is not published is closed to
-- students; staff keep reading everything (their policies are separate). The gate lives here, in
-- the RLS helpers the content policies already call, and in the storefront preview; the app only
-- words the state. Everything existing stays published.

alter table public.weeks add column is_published boolean not null default true;
alter table public.workout_templates add column is_published boolean not null default true;

comment on column public.weeks.is_published is 'Students read the days of an unpublished week of a block: none (E27 S6). Default true.';
comment on column public.workout_templates.is_published is 'Students read no day of an unpublished routine version (E27 S6). Default true.';

-- A week of a block is open unless its row says it is not published (a week with no row is open).
create function public.week_published(block uuid, week integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.weeks w where w.block_id = block and w.position = week and not w.is_published
  );
$$;

-- The same for a block position of a program: the app asks it for the week she is on or would move
-- to (a block she has not unlocked cannot be read by id).
create function public.program_week_published(program uuid, block_position integer, week integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.blocks b
    join public.weeks w on w.block_id = b.id
    where b.program_id = program and b.position = block_position and w.position = week and not w.is_published
  );
$$;

-- The routine versions of an unlocked block that exist but are not published, so Today can say a
-- version is not published yet instead of silently showing another one.
create function public.block_unpublished_versions(block uuid)
returns table (environment public.training_environment, level public.training_level)
language sql
stable
security definer
set search_path = ''
as $$
  select t.environment, t.level
  from public.block_templates bt
  join public.workout_templates t on t.id = bt.workout_template_id
  where bt.block_id = block
    and not t.is_published
    and public.block_unlocked((select auth.uid()), block);
$$;

-- The weeks of a program she is enrolled in that are not published, so her progress does not count the
-- days prescribed in them.
create function public.program_unpublished_weeks(program uuid)
returns table (block_position integer, week integer)
language sql
stable
security definer
set search_path = ''
as $$
  select b.position::integer, w.position::integer
  from public.blocks b
  join public.weeks w on w.block_id = b.id
  where b.program_id = program
    and not w.is_published
    and public.has_active_enrollment(program);
$$;

revoke execute on function public.program_unpublished_weeks(uuid) from public, anon;
grant execute on function public.program_unpublished_weeks(uuid) to authenticated;

revoke execute on function public.week_published(uuid, integer) from public, anon;
grant execute on function public.week_published(uuid, integer) to authenticated, service_role;
revoke execute on function public.program_week_published(uuid, integer, integer) from public, anon;
grant execute on function public.program_week_published(uuid, integer, integer) to authenticated, service_role;
revoke execute on function public.block_unpublished_versions(uuid) from public, anon;
grant execute on function public.block_unpublished_versions(uuid) to authenticated;

-- Days and exercises (policies call this), and through it videos (`video_readable`): a day is open
-- when its routine version is published and some block week it covers is published. Body of
-- 20261219120000_block_length.sql plus the two publish checks.
create or replace function public.workout_day_unlocked(day uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workout_days d
    join public.workout_templates t on t.id = d.workout_template_id
    join public.block_templates bt on bt.workout_template_id = d.workout_template_id
    join public.blocks b on b.id = bt.block_id
    join public.programs p on p.id = b.program_id
    where d.id = day
      and t.is_published
      and d.week_from <= bt.week_offset + p.weeks_per_block
      and d.week_to > bt.week_offset
      and public.block_unlocked((select auth.uid()), bt.block_id)
      and exists (
        select 1 from generate_series(1, p.weeks_per_block::integer) as w (n)
        where bt.week_offset + w.n between d.week_from and d.week_to
          and public.week_published(bt.block_id, w.n)
      )
  );
$$;

-- Routines: an unpublished version is not readable. Body of 20261202150000_content_locked_periods.sql.
create or replace function public.workout_template_unlocked(template uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workout_templates t
    join public.block_templates bt on bt.workout_template_id = t.id
    where t.id = template
      and t.is_published
      and public.block_unlocked((select auth.uid()), bt.block_id)
  );
$$;

-- Her weeks: the focus of an unpublished week stays closed too.
drop policy "weeks: students read weeks of unlocked blocks" on public.weeks;
create policy "weeks: students read published weeks of unlocked blocks" on public.weeks
  for select to authenticated using (is_published and public.block_unlocked((select auth.uid()), block_id));

-- "Next week": she cannot move into a week that is not published. Body of
-- 20261219120000_block_length.sql plus the refusal before the position is stored.
create or replace function public.advance_week(
  program uuid, from_block integer, from_week integer, missing_days smallint[], reason text)
returns table (block_position integer, week integer, moved boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  here record;
  to_block integer;
  to_week integer;
  note text := nullif(btrim(reason), '');
begin
  if me is null then
    raise exception 'advance_week needs a signed-in student' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(missing_days, '{}')) d where d is null or d not between 1 and 5)
     or cardinality(coalesce(missing_days, '{}')) <> (select count(distinct d) from unnest(coalesce(missing_days, '{}')) d) then
    raise exception 'missing days are distinct days 1-5' using errcode = '22023';
  end if;
  if char_length(note) > 1000 then
    raise exception 'the reason has at most 1000 characters' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(me::text || program::text, 0));
  select * into here from public.program_position(me, program);
  if not found then
    raise exception 'no active enrollment in this program' using errcode = 'P0002';
  end if;
  if (here.block_position, here.week) is distinct from (from_block, from_week) then
    return query select here.block_position, here.week, false;
    return;
  end if;

  if here.week < public.program_weeks_per_block(program) then
    to_block := here.block_position;
    to_week := here.week + 1;
  elsif exists (
    select 1 from public.active_enrollments(me) e
    where e.program_id = program
      and here.block_position + 1 between coalesce(e.block_from, 1) and coalesce(e.block_to, public.program_block_count(program))
      and here.block_position + 1 <= public.program_block_count(program)
  ) then
    to_block := here.block_position + 1;
    to_week := 1;
  else
    return query select here.block_position, here.week, false;
    return;
  end if;

  if not public.program_week_published(program, to_block, to_week) then
    raise exception 'week_not_open:%', to_week using errcode = 'P0001';
  end if;

  insert into public.program_positions (user_id, program_id, block_position, week)
  values (me, program, to_block, to_week)
  on conflict on constraint program_positions_pkey
  do update set block_position = excluded.block_position, week = excluded.week, updated_at = now();

  insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, missing_days, reason, kind, advanced_by)
  values (me, program, here.block_position, here.week, to_block, to_week,
          (select coalesce(array_agg(d order by d), '{}') from unnest(coalesce(missing_days, '{}')) d), note, 'student', me);

  return query select to_block, to_week, true;
end;
$$;

-- The storefront breakdown (E27 S3): day names only from published versions and published weeks; an
-- unpublished week returns one row with `week_published` false and no day, which the storefront
-- shows as "Próximamente". The return type changes, so the function is replaced.
drop function public.storefront_program_preview();
create function public.storefront_program_preview()
returns table (
  program_id uuid,
  block_position integer,
  block_title text,
  block_goal_md text,
  weeks_per_block integer,
  week_position integer,
  day_index integer,
  day_title text,
  week_published boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    b.position::integer,
    b.title,
    b.goal_md,
    p.weeks_per_block::integer,
    d.week_position,
    d.day_index,
    d.day_title,
    coalesce(d.published, true)
  from public.programs p
  join public.blocks b on b.program_id = p.id
  left join lateral (
    select w.week_position, wd.day_index::integer as day_index, min(wd.title) as day_title, true as published
    from public.block_templates bt
    join public.workout_templates t on t.id = bt.workout_template_id and t.is_published
    cross join generate_series(1, p.weeks_per_block::integer) as w (week_position)
    join public.workout_days wd
      on wd.workout_template_id = bt.workout_template_id
     and wd.week_from <= bt.week_offset + w.week_position
     and wd.week_to >= bt.week_offset + w.week_position
    where bt.block_id = b.id
      and public.week_published(b.id, w.week_position)
    group by w.week_position, wd.day_index
    union all
    select w.week_position, null::integer, null::text, false
    from generate_series(1, p.weeks_per_block::integer) as w (week_position)
    where not public.week_published(b.id, w.week_position)
  ) d on true
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title, b.position, d.week_position, d.day_index;
$$;

comment on function public.storefront_program_preview() is
  'Names of blocks, weeks and days of published programs on sale, for students who have not bought them (E27 S3, S6). Names only; unpublished weeks and versions show no days.';

revoke execute on function public.storefront_program_preview() from public, anon;
grant execute on function public.storefront_program_preview() to authenticated;
