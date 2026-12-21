-- Storefront sheet (odd/tasks/e27-strength-launch.md S2, S3). Before buying, a student reads a
-- program's public description and the locked breakdown of what it contains: each block's
-- position, title, goal and number of weeks, and each day's name per week. Never exercises, sets,
-- videos or guidelines. Students keep reading nothing of blocks, weeks or days through RLS; the
-- definer function below returns exactly these names for published programs with an active offer.

-- S2: public description (the storefront shows it as paragraphs).
alter table public.programs
  add column description_md text check (char_length(description_md) <= 4000);

comment on column public.programs.description_md is 'Public description shown in the storefront before buying (E27 S2).';

-- The storefront also reads the description. The return type changes, so the function is replaced.
drop function public.storefront_programs();
create function public.storefront_programs()
returns table (id uuid, title text, months_per_period smallint, description_md text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.title, p.months_per_period, p.description_md
  from public.programs p
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title;
$$;

revoke execute on function public.storefront_programs() from public, anon;
grant execute on function public.storefront_programs() to authenticated;

-- S3: the locked breakdown. One row per block and day; a block with no days yet returns one row
-- with null week and day. Block week w (1..programs.weeks_per_block) is routine week
-- block_templates.week_offset + w of each routine mapped to the block (the rule of
-- `workout_day_unlocked`); a day shows on that week when its week_from..week_to covers it.
-- Routine versions (home, gym, levels) may name the same day_index differently: one title per
-- block week and day_index, the alphabetically first, so the breakdown lists each day once.
create function public.storefront_program_preview()
returns table (
  program_id uuid,
  block_position integer,
  block_title text,
  block_goal_md text,
  weeks_per_block integer,
  week_position integer,
  day_index integer,
  day_title text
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
    d.day_title
  from public.programs p
  join public.blocks b on b.program_id = p.id
  left join lateral (
    select w.week_position, wd.day_index::integer as day_index, min(wd.title) as day_title
    from public.block_templates bt
    cross join generate_series(1, p.weeks_per_block) as w (week_position)
    join public.workout_days wd
      on wd.workout_template_id = bt.workout_template_id
     and wd.week_from <= bt.week_offset + w.week_position
     and wd.week_to >= bt.week_offset + w.week_position
    where bt.block_id = b.id
    group by w.week_position, wd.day_index
  ) d on true
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title, b.position, d.week_position, d.day_index;
$$;

comment on function public.storefront_program_preview() is
  'Names of blocks, weeks and days of published programs on sale, for students who have not bought them (E27 S3). Names only.';

revoke execute on function public.storefront_program_preview() from public, anon;
grant execute on function public.storefront_program_preview() to authenticated;
