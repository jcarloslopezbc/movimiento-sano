-- Access by progress (odd/tasks/e27-strength-launch.md S7). A program may be sold "por avance": a
-- purchase has no expiry, she logs until she completes the last week of what she bought through the
-- "next week" step, and from then on the program is read-only for her (routines, videos, history and
-- progress stay readable). Buying the next block reopens logging from its first week. Programs sold by
-- months (`access_mode = 'months'`, the default) keep today's rules untouched.

alter table public.programs
  add column access_mode text not null default 'months' check (access_mode in ('months', 'progress'));
comment on column public.programs.access_mode is 'months: access ends after the offer''s months (default). progress: no expiry; logging closes when she finishes the last week of what she bought, the program stays readable (E27 S7).';

-- Set by the database in the "next week" step, never by the client: students have no write policy on
-- enrollments. Null while logging is open.
alter table public.enrollments add column finished_on date;
comment on column public.enrollments.finished_on is 'Day she completed the last week of what this enrollment bought, in a program sold by progress: logging is closed from then on (E27 S7). Set by advance_week only.';

-- The one rule of "may she log?": an enrollment that is not finished and, in a program sold by
-- progress, only for the blocks it bought (a session of a finished block cannot be filed under the
-- next block's enrollment: no repeating). Every write policy of her logs asks it. Programs sold by
-- months never finish, so they answer as before.
create function public.enrollment_can_log(enrollment uuid, block integer default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.programs p on p.id = e.program_id
    where e.id = enrollment
      and e.finished_on is null
      and (
        block is null
        or p.access_mode <> 'progress'
        or block between coalesce(e.block_from, 1)
           and least(coalesce(e.block_to, public.program_block_count(e.program_id)), public.program_block_count(e.program_id))
      )
  );
$$;

-- Habits are per student, not per program: she logs them while at least one of her enrollments is open
-- (a membership or a purchase not finished), or she has no finished one at all (nothing changes for her).
-- It answers for herself (or for staff) only.
create function public.student_can_log(student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (student = (select auth.uid()) or public.is_staff())
    and (
      not exists (select 1 from public.enrollments e where e.user_id = student and e.finished_on is not null)
      or exists (select 1 from public.active_enrollments(student) e where e.finished_on is null)
    );
$$;

revoke execute on function public.enrollment_can_log(uuid, integer) from public, anon;
grant execute on function public.enrollment_can_log(uuid, integer) to authenticated;
revoke execute on function public.student_can_log(uuid) from public, anon;
grant execute on function public.student_can_log(uuid) to authenticated;

-- Sessions (and their diary, which is an update of the session): body of 20261204180000 plus the rule.
alter policy "workout_sessions: students open their own" on public.workout_sessions
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.workout_day_unlocked(workout_day_id))
  );

alter policy "workout_sessions: students update their own" on public.workout_sessions
  using (user_id = (select auth.uid()) and public.enrollment_can_log(enrollment_id, block_position))
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.workout_day_unlocked(workout_day_id))
  );

-- Sets: body of 20261204170000 plus the rule, through the session's enrollment.
alter policy "set_logs: students log in their own sessions" on public.set_logs
  with check (
    exists (
      select 1
      from public.workout_sessions s
      join public.day_exercises de on de.workout_day_id = s.workout_day_id
      where s.id = session_id and s.user_id = (select auth.uid()) and de.id = day_exercise_id
        and public.enrollment_can_log(s.enrollment_id, s.block_position)
    )
  );

alter policy "set_logs: students update their own sets" on public.set_logs
  using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_id and s.user_id = (select auth.uid()) and public.enrollment_can_log(s.enrollment_id, s.block_position)
    )
  )
  with check (
    exists (
      select 1
      from public.workout_sessions s
      join public.day_exercises de on de.workout_day_id = s.workout_day_id
      where s.id = session_id and s.user_id = (select auth.uid()) and de.id = day_exercise_id
        and public.enrollment_can_log(s.enrollment_id, s.block_position)
    )
  );

-- Check-ins: body of 20261204190000 plus the rule.
alter policy "check_ins: students check in for the current week" on public.check_ins
  with check (
    user_id = (select auth.uid())
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  );

alter policy "check_ins: students edit the current week" on public.check_ins
  using (
    user_id = (select auth.uid())
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  )
  with check (
    user_id = (select auth.uid())
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  );

-- Habits: body of 20261208160000 plus the per-student rule.
alter policy "habit_checks: students check this week up to today" on public.habit_checks
  with check (
    user_id = (select auth.uid())
    and public.habit_day_open(day)
    and public.student_can_log(user_id)
    and exists (select 1 from public.habits h where h.id = habit_id and h.is_active)
  );

alter policy "habit_checks: students uncheck this week" on public.habit_checks
  using (user_id = (select auth.uid()) and public.habit_day_open(day) and public.student_can_log(user_id));

-- Same grant as 20261221130000 (the latest definition); only `ends_on` changes: a program sold by
-- progress has none. The start rule (access_from) is untouched.
create or replace function public.grant_payment(payment uuid)
returns public.payments
language plpgsql
set search_path = ''
as $$
declare
  pay public.payments;
  first_block integer;
  last_block integer;
  total_blocks integer;
  per_period integer;
  starts date := public.access_today();
  mode text;
  granted uuid;
begin
  select * into strict pay from public.payments where id = payment for update;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(pay.user_id::text, '') || pay.program_id::text, 0));
  -- Only a pending payment is granted, once.
  if pay.status <> 'pending' then
    return pay;
  end if;
  -- The buyer's account was deleted while the payment was pending: nobody to grant; staff refund it.
  if pay.user_id is null then
    update public.payments set status = 'unfulfilled' where id = payment returning * into pay;
    return pay;
  end if;

  first_block := public.next_block_for(pay.user_id, pay.program_id);
  if first_block is null then
    update public.payments set status = 'unfulfilled' where id = payment returning * into pay;
    return pay;
  end if;

  total_blocks := public.program_block_count(pay.program_id);
  select months_per_period, greatest(starts, coalesce(access_from, starts)), access_mode
    into strict per_period, starts, mode
    from public.programs where id = pay.program_id;
  last_block := case
    when pay.offer_periods is null then total_blocks
    else least(first_block + pay.offer_periods * per_period - 1, total_blocks)
  end;

  insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, stripe_ref, block_from, block_to)
  values (
    pay.user_id, pay.program_id, 'active', starts,
    case when mode = 'progress' then null else (starts + make_interval(months => pay.access_months))::date - 1 end,
    case pay.provider when 'transfer' then 'transfer'::public.enrollment_source else 'stripe'::public.enrollment_source end,
    case pay.provider when 'stripe' then pay.provider_session_id end,
    case when first_block = 1 and last_block = total_blocks then null else first_block end,
    case when first_block = 1 and last_block = total_blocks then null else last_block end
  )
  returning id into granted;

  update public.payments set status = 'paid', enrollment_id = granted where id = payment returning * into pay;
  return pay;
end;
$$;


-- Body of 20261219120000 (the latest); only enrollments that are not finished compete for her position
-- (so buying the next block moves her into it), and a finished one stays as the last resort: she is
-- left on the last week of the last block she finished, where Today shows it read-only.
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
           e.starts_on,
           e.finished_on
    from public.active_enrollments(target) e
    where e.program_id = program
  ), candidates as (
    (select stored_block as b, stored_week as w, x.id, 1 as rank
     from bought x where x.finished_on is null and stored_block between x.first and x.last
     order by x.selected_at desc nulls last, x.starts_on desc limit 1)
    union all
    (select x.first, 1, x.id, 2
     from bought x where x.finished_on is null and x.first > stored_block
     order by x.first, x.selected_at desc nulls last, x.starts_on desc limit 1)
    union all
    (select x.last, last_week, x.id, 3
     from bought x where x.finished_on is null and x.last < stored_block
     order by x.last desc, x.selected_at desc nulls last, x.starts_on desc limit 1)
    union all
    (select x.last, last_week, x.id, 4
     from bought x where x.finished_on is not null
     order by x.last desc, x.starts_on desc limit 1)
  )
  select c.b, c.w, c.id from candidates c order by c.rank limit 1;
end;
$$;


-- Body of 20261221150000 (the latest, with the publish check); only the finishing is new.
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
  last_bought integer;
  closes boolean;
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

  -- E27 S7: completing the last week of what this enrollment bought, in a program sold by progress,
  -- finishes it (logging closes). The database decides it here, never the client.
  select least(coalesce(e.block_to, public.program_block_count(program)), public.program_block_count(program)) into last_bought
  from public.enrollments e
  join public.programs p on p.id = e.program_id
  where e.id = here.enrollment_id and p.access_mode = 'progress' and e.finished_on is null;
  closes := last_bought is not null
    and here.block_position = last_bought
    and here.week = public.program_weeks_per_block(program);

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
    if closes then
      update public.enrollments set finished_on = public.access_today() where id = here.enrollment_id;
    end if;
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

  -- She moves on into the next block she bought: the block she completes closes.
  if closes then
    update public.enrollments set finished_on = public.access_today() where id = here.enrollment_id;
  end if;

  return query select to_block, to_week, true;
end;
$$;


-- The storefront says how a program's access works. The return type changes, so the function is replaced
-- (body of 20261221130000 plus the column).
drop function public.storefront_programs();
create function public.storefront_programs()
returns table (id uuid, title text, months_per_period smallint, description_md text, access_from date, access_mode text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.title, p.months_per_period, p.description_md, p.access_from, p.access_mode
  from public.programs p
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title;
$$;

revoke execute on function public.storefront_programs() from public, anon;
grant execute on function public.storefront_programs() to authenticated;
