-- Week by completion (odd/tasks/e21-week-by-completion.md S2, S4, S5, S7, S8). The student's place
-- in a program is no longer the calendar drip (28-day blocks from starts_on plus unlock_offset): it
-- is stored per student and program and moves only when she presses "next week" (`advance_week`)
-- or the coach places her (`set_program_position`). Stored per program, not per enrollment, because
-- buying the next block creates another enrollment and must not move her. Every gate that used the
-- drip (`block_unlocked`, so routines, days, videos, sessions and the outline; `check_in_is_current`)
-- reads `program_position`. `enrollment_current_block`, `enrollment_position` and `unlock_offset`
-- are no longer read; a later contract migration drops them.

create table public.program_positions (
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  block_position smallint not null check (block_position >= 1),
  week smallint not null check (week between 1 and 4),
  updated_at timestamptz not null default now(),
  primary key (user_id, program_id)
);

comment on table public.program_positions is 'Where each student is in each program (block and week); moved by advance_week and set_program_position only.';

create type public.week_advance_kind as enum ('student', 'coach');

create table public.week_advances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  from_block smallint check (from_block >= 1),
  from_week smallint check (from_week between 1 and 4),
  to_block smallint not null check (to_block >= 1),
  to_week smallint not null check (to_week between 1 and 4),
  -- Days of the week she left without completing (S5), as the app saw them when she pressed.
  missing_days smallint[] not null default '{}',
  reason text check (reason <> '' and char_length(reason) <= 1000),
  kind public.week_advance_kind not null,
  advanced_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.week_advances is 'Every move of a program position: the student''s button (with the days she skipped and her optional reason) or the coach''s selector.';

create index week_advances_user_idx on public.week_advances (user_id, program_id, created_at desc);

alter table public.program_positions enable row level security;
alter table public.week_advances enable row level security;

revoke all on public.program_positions from anon, authenticated;
revoke all on public.week_advances from anon, authenticated;
grant select on public.program_positions to authenticated;
grant select on public.week_advances to authenticated;

create policy "program_positions: own row, or staff reads all"
  on public.program_positions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

create policy "week_advances: own rows, or staff reads all"
  on public.week_advances for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

-- Where a student is in a program today, among the blocks her active enrollments bought, and the
-- enrollment that holds that block (her sessions go there). The stored block when an active
-- enrollment holds it; else week 1 of the first bought block after it (no row yet, or the block's
-- enrollment ended); else week 4 of the last bought block before it. A program without blocks still
-- gives block 1 (the app shows "Tu rutina se está preparando"). No row without an active enrollment.
create function public.program_position(target uuid, program uuid)
returns table (block_position integer, week integer, enrollment_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  total integer := public.program_block_count(program);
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
    (select x.last, 4, x.id, 3
     from bought x where x.last < stored_block
     order by x.last desc, x.selected_at desc nulls last, x.starts_on desc limit 1)
  )
  select c.b, c.w, c.id from candidates c order by c.rank limit 1;
end;
$$;

revoke execute on function public.program_position(uuid, uuid) from public, anon;
grant execute on function public.program_position(uuid, uuid) to authenticated, service_role;

-- S3-S5: the student's "next week" button. `from_block`/`from_week` is the week the app showed: a
-- second press for a week she already left (double tap, another tab) changes nothing. Week 4 moves to
-- week 1 of the next block only when she bought it; otherwise nothing moves. A move records the days
-- she left undone and her optional reason (trimmed; blank is none) for the coach.
create function public.advance_week(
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

  if here.week < 4 then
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

revoke execute on function public.advance_week(uuid, integer, integer, smallint[], text) from public, anon;
grant execute on function public.advance_week(uuid, integer, integer, smallint[], text) to authenticated;

-- S7: the coach's "Mover a bloque X · semana Y" on one of her enrollments valid today: any block
-- that enrollment bought, weeks 1-4. Staff only. An ended or pending enrollment is refused: the
-- position would be stored but `program_position` would not show it.
create function public.set_program_position(enrollment uuid, block integer, target_week integer)
returns table (block_position integer, week integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  e public.enrollments;
  total integer;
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
  if target_week is null or target_week not between 1 and 4 then
    raise exception 'weeks are 1-4' using errcode = '22023';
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

revoke execute on function public.set_program_position(uuid, integer, integer) from public, anon;
grant execute on function public.set_program_position(uuid, integer, integer) to authenticated;

-- A block is unlocked when one of the user's active enrollments bought it and it is at or before
-- her current block in that program (S2): blocks she finished stay readable.
create or replace function public.block_unlocked(target uuid, block uuid)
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
    cross join lateral public.program_position(target, b.program_id) p
    where b.id = block
      and b.position between coalesce(e.block_from, 1) and coalesce(e.block_to, public.program_block_count(b.program_id))
      and b.position <= p.block_position
  );
end;
$$;

-- A check-in is written only for her current block and week, in the enrollment that holds it; the
-- monthly close-out only in week 4.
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
      and (check_scope = 'week' or check_week = 4)
  );
$$;

-- S8: nobody moves on the release. Each student's position in each program starts where the
-- calendar had her: the drip of the enrollment the app shows (valid today; the one she chose, else
-- the latest started), with its unlock_offset. Enrollments not valid today seed nothing (a new
-- purchase starts at its first block, as before), nor do students the drip had not reached yet
-- (they start at their first bought block). Never overwrites.
-- Kept (not callable by users) until the contract migration so it can be tested.
create function public.seed_program_positions()
returns void
language sql
set search_path = ''
as $$
  insert into public.program_positions (user_id, program_id, block_position, week)
  select chosen.user_id, chosen.program_id, p.block_position, p.week
  from (
    select distinct on (e.user_id, e.program_id) e.*
    from public.enrollments e
    where e.status = 'active'
      and e.starts_on <= public.access_today()
      and (e.ends_on is null or e.ends_on >= public.access_today())
    order by e.user_id, e.program_id,
      e.selected_at desc nulls last,
      e.starts_on desc
  ) chosen
  cross join lateral public.enrollment_position(
    chosen.starts_on, chosen.unlock_offset, chosen.block_from, chosen.block_to,
    public.access_today(), public.program_block_count(chosen.program_id)) p
  on conflict on constraint program_positions_pkey do nothing;
$$;

revoke execute on function public.seed_program_positions() from public, anon, authenticated;

select public.seed_program_positions();
