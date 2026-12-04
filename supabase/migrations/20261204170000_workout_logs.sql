-- Workout logs (docs/technical-spec.md §4.3, §4.4; odd/tasks/e5-workout-session.md S3).
-- A session is one student doing one routine day; a set log is one set of one exercise in it.
-- Writes are upserts on `client_id` (the phone keeps the same id when it retries, S5), so a retry
-- updates the row it created and, under RLS, can never touch another student's row.

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  workout_day_id uuid not null references public.workout_days (id) on delete cascade,
  -- Where she was in the program when she trained (block, week in the block, day of the week).
  block_position smallint not null check (block_position between 1 and 12),
  week smallint not null check (week between 1 and 4),
  day_index smallint not null check (day_index between 1 and 5),
  started_at timestamptz not null default now(),
  -- Null while the session is open; finishing it marks the day completed.
  completed_at timestamptz,
  client_id uuid not null unique,
  created_at timestamptz not null default now()
);

comment on table public.workout_sessions is 'One student training one routine day (E5); completed_at marks the day done.';

-- One open session per day of her week, so two screens cannot split her sets.
create unique index workout_sessions_one_open_per_day
  on public.workout_sessions (enrollment_id, workout_day_id, block_position, week)
  where completed_at is null;
create index workout_sessions_user_idx on public.workout_sessions (user_id, enrollment_id, block_position, week);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  day_exercise_id uuid not null references public.day_exercises (id) on delete cascade,
  set_index smallint not null check (set_index >= 1),
  weight_kg numeric(6, 2) check (weight_kg >= 0),
  reps integer check (reps >= 0),
  duration_s integer check (duration_s >= 0),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  client_id uuid not null unique,
  logged_at timestamptz not null default now(),
  unique (session_id, day_exercise_id, set_index)
);

comment on table public.set_logs is 'One logged set of an exercise inside a workout session (E5): weight, reps or seconds, optional RPE.';

create index set_logs_day_exercise_idx on public.set_logs (day_exercise_id);

-- The day of the week comes from the routine day, never from the client.
create function public.workout_sessions_set_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.day_index := (select d.day_index from public.workout_days d where d.id = new.workout_day_id);
  return new;
end;
$$;

create trigger workout_sessions_set_day
  before insert on public.workout_sessions
  for each row execute function public.workout_sessions_set_day();

-- What identifies a session or a set never changes; an upsert retry that repeats the same values is fine.
create function public.workout_sessions_freeze()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.user_id, new.enrollment_id, new.workout_day_id, new.block_position, new.week, new.day_index, new.client_id)
     is distinct from (old.user_id, old.enrollment_id, old.workout_day_id, old.block_position, old.week, old.day_index, old.client_id) then
    raise exception 'a workout session cannot change owner, enrollment, day or client id' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger workout_sessions_freeze
  before update on public.workout_sessions
  for each row execute function public.workout_sessions_freeze();

create function public.set_logs_freeze()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.session_id, new.day_exercise_id, new.set_index, new.client_id)
     is distinct from (old.session_id, old.day_exercise_id, old.set_index, old.client_id) then
    raise exception 'a set log cannot change session, exercise, set number or client id' using errcode = 'insufficient_privilege';
  end if;
  -- Stamped by the database, so "her latest set of an exercise" cannot be forged.
  new.logged_at := now();
  return new;
end;
$$;

create trigger set_logs_freeze
  before update on public.set_logs
  for each row execute function public.set_logs_freeze();

alter table public.workout_sessions enable row level security;
alter table public.set_logs enable row level security;
revoke all on public.workout_sessions from anon, authenticated;
revoke all on public.set_logs from anon, authenticated;
-- No delete for students. The update grants cover every column an upsert may repeat; the freeze
-- triggers above keep the identifying ones from changing.
grant select on public.workout_sessions, public.set_logs to authenticated;
grant insert (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id)
  on public.workout_sessions to authenticated;
grant update (user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id)
  on public.workout_sessions to authenticated;
grant insert (id, session_id, day_exercise_id, set_index, weight_kg, reps, duration_s, rpe, client_id)
  on public.set_logs to authenticated;
grant update (session_id, day_exercise_id, set_index, weight_kg, reps, duration_s, rpe, client_id)
  on public.set_logs to authenticated;

-- Sessions: a student works on her own enrollment, and only on a day she has unlocked.
create policy "workout_sessions: own rows, or staff reads all"
  on public.workout_sessions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

create policy "workout_sessions: students open their own"
  on public.workout_sessions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.enrollments e where e.id = enrollment_id and e.user_id = (select auth.uid()))
    and (select public.workout_day_unlocked(workout_day_id))
  );

create policy "workout_sessions: students update their own"
  on public.workout_sessions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.enrollments e where e.id = enrollment_id and e.user_id = (select auth.uid()))
    and (select public.workout_day_unlocked(workout_day_id))
  );

-- Sets: through her own session, and only exercises of that session's day.
create policy "set_logs: own sets, or staff reads all"
  on public.set_logs for select to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.workout_sessions s where s.id = session_id and s.user_id = (select auth.uid()))
  );

create policy "set_logs: students log in their own sessions"
  on public.set_logs for insert to authenticated
  with check (
    exists (
      select 1
      from public.workout_sessions s
      join public.day_exercises de on de.workout_day_id = s.workout_day_id
      where s.id = session_id and s.user_id = (select auth.uid()) and de.id = day_exercise_id
    )
  );

create policy "set_logs: students update their own sets"
  on public.set_logs for update to authenticated
  using (exists (select 1 from public.workout_sessions s where s.id = session_id and s.user_id = (select auth.uid())))
  with check (
    exists (
      select 1
      from public.workout_sessions s
      join public.day_exercises de on de.workout_day_id = s.workout_day_id
      where s.id = session_id and s.user_id = (select auth.uid()) and de.id = day_exercise_id
    )
  );
