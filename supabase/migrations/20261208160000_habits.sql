-- Weekly habits (odd/tasks/e14-wix-parity.md S4), after the coach's "bitácora" ("HÁBITOS QUE SUMAN"):
-- staff keep the list (seeded with the five bitácora habits); a student checks a habit per day,
-- Monday to Sunday of the current week, never a day that has not come, only for herself.

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 80),
  position integer not null check (position >= 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table public.habits is 'Weekly habits students check per day (E14 S4); staff edit the list.';

insert into public.habits (title, position) values
  ('Moverme', 1),
  ('Tomar dos litros de agua.', 2),
  ('Verduras en cada comida', 3),
  ('Horario para dormir', 4),
  ('Tomar el sol', 5);

create table public.habit_checks (
  user_id uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null references public.habits (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, habit_id, day)
);

comment on table public.habit_checks is 'A habit a student did on a day (E14 S4).';

-- Monday of the week of a date (ISO weeks, as the bitácora L-D grid).
create function public.week_start(day date)
returns date
language sql
immutable
set search_path = ''
as $$
  select day - (extract(isodow from day)::int - 1);
$$;

-- Whether a student may check or uncheck a day: Monday of the current week up to today (Mexico City,
-- `access_today()`, which students cannot call directly).
create function public.habit_day_open(day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select day between public.week_start(public.access_today()) and public.access_today();
$$;

revoke execute on function public.habit_day_open(date) from public, anon;
grant execute on function public.habit_day_open(date) to authenticated;

alter table public.habits enable row level security;
alter table public.habit_checks enable row level security;
revoke all on public.habits, public.habit_checks from anon, authenticated;

grant select, insert (title, position, is_active), update (title, position, is_active) on public.habits to authenticated;
create policy "habits: signed-in users read" on public.habits
  for select to authenticated using (true);
create policy "habits: staff add" on public.habits
  for insert to authenticated with check ((select public.is_staff()));
create policy "habits: staff edit" on public.habits
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

grant select, insert (user_id, habit_id, day), delete on public.habit_checks to authenticated;
create policy "habit_checks: own rows, or staff reads all" on public.habit_checks
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_staff()));
-- Only habits staff keep visible: a hidden habit takes no new checks.
create policy "habit_checks: students check this week up to today" on public.habit_checks
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and public.habit_day_open(day)
    and exists (select 1 from public.habits h where h.id = habit_id and h.is_active)
  );
create policy "habit_checks: students uncheck this week" on public.habit_checks
  for delete to authenticated using (
    user_id = (select auth.uid()) and public.habit_day_open(day)
  );
