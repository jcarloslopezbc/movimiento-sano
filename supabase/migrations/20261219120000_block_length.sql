-- Block length per program (odd/tasks/e24-block-length.md T1: S1-S4, S9). A program's blocks last
-- 4 weeks (every current program) or 8 (Sistema de Fuerza Progresiva). Every place that stored or
-- checked "weeks 1-4" of a block now reads the program's `weeks_per_block`. Existing rows keep 4.

alter table public.programs
  add column weeks_per_block smallint not null default 4 check (weeks_per_block in (4, 8));

comment on column public.programs.weeks_per_block is 'Weeks in each block of the program: 4 (default) or 8. Weeks of a block, positions, sessions and check-ins run 1..weeks_per_block.';

-- Weeks in a block of a program (4 when the program does not exist).
create function public.program_weeks_per_block(program uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.weeks_per_block from public.programs p where p.id = program), 4)::integer;
$$;

revoke execute on function public.program_weeks_per_block(uuid) from public, anon;
grant execute on function public.program_weeks_per_block(uuid) to authenticated, service_role;

-- Table checks: the widest block has 8 weeks; the trigger below narrows it to the program's length.
alter table public.weeks drop constraint weeks_position_check;
alter table public.weeks add constraint weeks_position_check check (position between 1 and 8);
alter table public.workout_sessions drop constraint workout_sessions_week_check;
alter table public.workout_sessions add constraint workout_sessions_week_check check (week between 1 and 8);
alter table public.check_ins drop constraint check_ins_week_check;
alter table public.check_ins add constraint check_ins_week_check check (week between 1 and 8);
alter table public.program_positions drop constraint program_positions_week_check;
alter table public.program_positions add constraint program_positions_week_check check (week between 1 and 8);
alter table public.week_advances drop constraint week_advances_from_week_check;
alter table public.week_advances add constraint week_advances_from_week_check check (from_week between 1 and 8);
alter table public.week_advances drop constraint week_advances_to_week_check;
alter table public.week_advances add constraint week_advances_to_week_check check (to_week between 1 and 8);

-- S4: the monthly close-out closes every 4th week of the block (weeks 4 and 8 of an 8-week block).
alter table public.check_ins drop constraint check_ins_check;
alter table public.check_ins add constraint check_ins_monthly_week check (scope = 'week' or week % 4 = 0);

-- S2: a week never exceeds the length of the program's blocks. Security definer: the writer may be
-- a student, who does not read every program.
create function public.weeks_check_length()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.position > public.program_weeks_per_block((select b.program_id from public.blocks b where b.id = new.block_id)) then
    raise exception 'a week falls outside the block''s weeks' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger weeks_check_length
  before insert or update of position, block_id on public.weeks
  for each row execute function public.weeks_check_length();

create function public.enrollment_week_check_length()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.week > public.program_weeks_per_block((select e.program_id from public.enrollments e where e.id = new.enrollment_id)) then
    raise exception 'week % falls outside the program''s block length', new.week using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger workout_sessions_check_length
  before insert or update of week, enrollment_id on public.workout_sessions
  for each row execute function public.enrollment_week_check_length();

create trigger check_ins_check_length
  before insert or update of week, enrollment_id on public.check_ins
  for each row execute function public.enrollment_week_check_length();

create function public.program_week_check_length()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  weeks integer := public.program_weeks_per_block(new.program_id);
begin
  if tg_table_name = 'program_positions' then
    if new.week > weeks then
      raise exception 'week % falls outside the program''s block length', new.week using errcode = '23514';
    end if;
  elsif new.to_week > weeks or coalesce(new.from_week, 1) > weeks then
    raise exception 'a week falls outside the program''s block length' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger program_positions_check_length
  before insert or update of week, program_id on public.program_positions
  for each row execute function public.program_week_check_length();

create trigger week_advances_check_length
  before insert or update of from_week, to_week, program_id on public.week_advances
  for each row execute function public.program_week_check_length();

-- Changing the length never strands stored data: it cannot shrink below a week already stored, and
-- a mapped routine must still cover every block of the program.
create function public.programs_check_weeks_per_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.weeks w join public.blocks b on b.id = w.block_id where b.program_id = new.id and w.position > new.weeks_per_block)
     or exists (select 1 from public.program_positions x where x.program_id = new.id and x.week > new.weeks_per_block)
     or exists (select 1 from public.week_advances x where x.program_id = new.id and greatest(x.to_week, coalesce(x.from_week, 1)) > new.weeks_per_block)
     or exists (select 1 from public.workout_sessions s join public.enrollments e on e.id = s.enrollment_id where e.program_id = new.id and s.week > new.weeks_per_block)
     or exists (select 1 from public.check_ins c join public.enrollments e on e.id = c.enrollment_id where e.program_id = new.id and c.week > new.weeks_per_block) then
    raise exception 'the block length cannot be shorter than the weeks already stored' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.block_templates bt
    join public.blocks b on b.id = bt.block_id
    join public.workout_templates t on t.id = bt.workout_template_id
    where b.program_id = new.id and bt.week_offset + new.weeks_per_block > t.cover_weeks) then
    raise exception 'a mapped block falls outside the routine''s weeks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

create trigger programs_check_weeks_per_block
  before update of weeks_per_block on public.programs
  for each row when (old.weeks_per_block is distinct from new.weeks_per_block)
  execute function public.programs_check_weeks_per_block();

-- A block moved to another program keeps its weeks inside that program's length.
create function public.blocks_check_length()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.weeks w where w.block_id = new.id and w.position > public.program_weeks_per_block(new.program_id)) then
    raise exception 'a week falls outside the block''s weeks' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger blocks_check_length
  before update of program_id on public.blocks
  for each row when (old.program_id is distinct from new.program_id)
  execute function public.blocks_check_length();

revoke execute on function public.weeks_check_length() from public, anon, authenticated;
revoke execute on function public.enrollment_week_check_length() from public, anon, authenticated;
revoke execute on function public.program_week_check_length() from public, anon, authenticated;
revoke execute on function public.programs_check_weeks_per_block() from public, anon, authenticated;
revoke execute on function public.blocks_check_length() from public, anon, authenticated;

-- S3: a block uses routine weeks week_offset + 1 .. week_offset + weeks_per_block.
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
    join public.block_templates bt on bt.workout_template_id = d.workout_template_id
    join public.blocks b on b.id = bt.block_id
    join public.programs p on p.id = b.program_id
    where d.id = day
      and d.week_from <= bt.week_offset + p.weeks_per_block
      and d.week_to > bt.week_offset
      and public.block_unlocked((select auth.uid()), bt.block_id)
  );
$$;

create or replace function public.block_templates_check_program()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  routine record;
  blk record;
begin
  -- FOR SHARE: a concurrent move of the block or routine to another program, or a change of
  -- the routine's length, waits for this transaction, so the checks cannot be raced.
  select program_id, cover_weeks into routine
    from public.workout_templates where id = new.workout_template_id for share;
  select b.program_id, p.weeks_per_block into blk
    from public.blocks b join public.programs p on p.id = b.program_id
    where b.id = new.block_id for share of b;
  if blk.program_id is distinct from routine.program_id then
    raise exception 'a block maps only to a routine of its own program' using errcode = 'RT001';
  end if;
  if new.week_offset + blk.weeks_per_block > routine.cover_weeks then
    raise exception 'a mapped block falls outside the routine''s weeks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

create or replace function public.workout_templates_keep_weeks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.workout_days where workout_template_id = new.id and week_to > new.cover_weeks)
     or exists (
       select 1 from public.block_templates bt
       join public.blocks b on b.id = bt.block_id
       join public.programs p on p.id = b.program_id
       where bt.workout_template_id = new.id and bt.week_offset + p.weeks_per_block > new.cover_weeks) then
    raise exception 'a routine cannot end before its days and mapped blocks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

-- S2: the fallback week is the last week of the block; the button advances inside the block until its
-- last week; the coach selects any week of the block.
create or replace function public.program_position(target uuid, program uuid)
returns table (block_position integer, week integer, enrollment_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  total integer := public.program_block_count(program);
  last_week integer := public.program_weeks_per_block(program);
  stored_block integer := 0;
  stored_week integer := 1;
begin
  if (select auth.uid()) is not null and target <> (select auth.uid()) and not public.is_staff() then
    return;
  end if;
  select p.block_position, p.week into stored_block, stored_week
  from public.program_positions p
  where p.user_id = target and p.program_id = program;
  stored_block := coalesce(stored_block, 0);
  stored_week := coalesce(stored_week, 1);

  return query
  with bought as (
    select e.id,
           coalesce(e.block_from, 1)::integer as first,
           greatest(least(coalesce(e.block_to, total), total), coalesce(e.block_from, 1))::integer as last,
           e.selected_at,
           e.starts_on
    from public.active_enrollments(target) e
    where e.program_id = program
  ), candidates as (
    (select stored_block as b, stored_week as w, x.id, 1 as rank
     from bought x where stored_block between x.first and x.last
     order by x.selected_at desc nulls last, x.starts_on desc limit 1)
    union all
    (select x.first, 1, x.id, 2
     from bought x where x.first > stored_block
     order by x.first, x.selected_at desc nulls last, x.starts_on desc limit 1)
    union all
    (select x.last, last_week, x.id, 3
     from bought x where x.last < stored_block
     order by x.last desc, x.selected_at desc nulls last, x.starts_on desc limit 1)
  )
  select c.b, c.w, c.id from candidates c order by c.rank limit 1;
end;
$$;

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

create or replace function public.set_program_position(enrollment uuid, block integer, target_week integer)
returns table (block_position integer, week integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  e public.enrollments;
  total integer;
  weeks integer;
  here record;
begin
  if not public.is_staff() then
    raise exception 'only staff move a student in her program' using errcode = '42501';
  end if;
  select * into e from public.enrollments where id = enrollment;
  if not found then
    raise exception 'enrollment not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.active_enrollments(e.user_id) a where a.id = e.id) then
    raise exception 'the enrollment is not valid today' using errcode = '22023';
  end if;
  total := public.program_block_count(e.program_id);
  weeks := public.program_weeks_per_block(e.program_id);
  if target_week is null or target_week not between 1 and weeks then
    raise exception 'weeks are 1-%', weeks using errcode = '22023';
  end if;
  if block is null or block not between coalesce(e.block_from, 1) and least(coalesce(e.block_to, total), total) then
    raise exception 'block % is not in this enrollment', block using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(e.user_id::text || e.program_id::text, 0));
  select * into here from public.program_position(e.user_id, e.program_id);

  insert into public.program_positions (user_id, program_id, block_position, week)
  values (e.user_id, e.program_id, block, target_week)
  on conflict on constraint program_positions_pkey
  do update set block_position = excluded.block_position, week = excluded.week, updated_at = now();

  insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, kind, advanced_by)
  values (e.user_id, e.program_id, here.block_position, here.week, block, target_week, 'coach', me);

  return query select block, target_week;
end;
$$;

-- A check-in is written only for her current block and week, in the enrollment that holds it; the
-- monthly close-out only every 4th week of the block (S4).
create or replace function public.check_in_is_current(
  enrollment uuid, check_scope public.check_in_scope, block integer, check_week integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.active_enrollments((select auth.uid())) e
    cross join lateral public.program_position(e.user_id, e.program_id) p
    where e.id = enrollment
      and p.enrollment_id = e.id
      and p.block_position = block
      and p.week = check_week
      and (check_scope = 'week' or check_week % 4 = 0)
  );
$$;

-- S9: consecutive weeks count with the program's block length (block_position - 1) * weeks_per_block + week.
create or replace function public.generate_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  settings public.alert_settings;
  today date := public.access_today();
  changed integer := 0;
  n integer;
begin
  select * into strict settings from public.alert_settings;

  -- Pain check-ins the coach has not seen (the save trigger normally covers them): none when the
  -- student has a pain alert raised, reviewed or resolved since the check-in was created. Never keyed
  -- on updated_at, so editing a note cannot reopen a resolved alert.
  insert into public.alerts (user_id, kind, check_in_id, payload)
  select c.user_id, 'pain_reported', c.id,
         jsonb_build_object('pain_zones', to_jsonb(c.pain_zones), 'scope', c.scope, 'block_position', c.block_position, 'week', c.week)
  from public.check_ins c
  where c.pain
    and not exists (
      select 1 from public.alerts a
      where a.user_id = c.user_id and a.kind = 'pain_reported'
        and greatest(a.created_at, a.acknowledged_at, a.resolved_at) >= c.created_at)
  on conflict do nothing;
  get diagnostics n = row_count;
  changed := changed + n;

  -- High fatigue: the last N weekly check-ins of an active enrollment are consecutive weeks and all
  -- at or above the threshold. One alert per latest check-in, so a resolved alert is not reopened
  -- until a new check-in extends the streak.
  insert into public.alerts (user_id, kind, check_in_id, payload)
  select s.user_id, 'high_fatigue_streak', s.latest, jsonb_build_object(
    'weeks', settings.fatigue_weeks, 'threshold', settings.fatigue_threshold, 'enrollment_id', s.enrollment_id)
  from (
    select r.user_id, r.enrollment_id, (array_agg(r.id order by r.rn))[1] as latest
    from (
      select c.id, c.user_id, c.enrollment_id, c.fatigue,
             (c.block_position - 1) * p.weeks_per_block + c.week as idx,
             row_number() over (partition by c.enrollment_id order by (c.block_position - 1) * p.weeks_per_block + c.week desc) as rn
      from public.check_ins c
      join public.enrollments e on e.id = c.enrollment_id
      join public.programs p on p.id = e.program_id
      where c.scope = 'week' and p.is_published and e.status = 'active'
        and e.starts_on <= today and (e.ends_on is null or e.ends_on >= today)
    ) r
    where r.rn <= settings.fatigue_weeks
    group by r.user_id, r.enrollment_id
    having count(*) = settings.fatigue_weeks
       and min(r.fatigue) >= settings.fatigue_threshold
       and max(r.idx) - min(r.idx) = settings.fatigue_weeks - 1
  ) s
  where not exists (
    select 1 from public.alerts a
    where a.user_id = s.user_id and a.kind = 'high_fatigue_streak' and a.check_in_id = s.latest)
  on conflict do nothing;
  get diagnostics n = row_count;
  changed := changed + n;

  -- An open inactive alert resolves itself once she completed a session after it was raised.
  update public.alerts a
  set status = 'resolved', resolved_at = now()
  where a.kind = 'inactive' and a.status in ('open', 'acknowledged')
    and exists (
      select 1 from public.workout_sessions s
      where s.user_id = a.user_id and s.completed_at is not null and s.completed_at > a.created_at);
  get diagnostics n = row_count;
  changed := changed + n;

  -- Inactive: every active enrollment of hers has gone `inactive_days` without a completed session
  -- (Mexico City dates), counted from her last completed session or, if none, from starts_on.
  insert into public.alerts (user_id, kind, payload)
  select i.user_id, 'inactive', jsonb_build_object('days', today - i.last_active, 'last_active_on', i.last_active, 'threshold', settings.inactive_days)
  from (
    select e.user_id,
           max(coalesce(
             (select max((s.completed_at at time zone 'America/Mexico_City')::date)
              from public.workout_sessions s where s.enrollment_id = e.id and s.completed_at is not null),
             e.starts_on)) as last_active
    from public.enrollments e
    join public.programs p on p.id = e.program_id
    where p.is_published and e.status = 'active'
      and e.starts_on <= today and (e.ends_on is null or e.ends_on >= today)
    group by e.user_id
  ) i
  where today - i.last_active >= settings.inactive_days
    -- A gap the coach already resolved by hand (vacation, injury) is not raised again; a new gap,
    -- after she trains, has a later last_active_on and raises a new alert.
    and not exists (
      select 1 from public.alerts a
      where a.user_id = i.user_id and a.kind = 'inactive' and a.status = 'resolved'
        and (a.payload ->> 'last_active_on')::date >= i.last_active)
  on conflict do nothing;
  get diagnostics n = row_count;
  changed := changed + n;

  return changed;
end;
$$;
