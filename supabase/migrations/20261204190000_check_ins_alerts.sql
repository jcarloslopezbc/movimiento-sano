-- Check-ins and alerts (odd/tasks/e7-check-ins.md T1: S1, S2, S4 and the storage part of S3;
-- docs/technical-spec.md §5.6, §217-218). A student closes her week (or month, at week 4) with
-- fatigue, progress and pain; alerts tell the coach about pain, sustained fatigue and inactivity.

create type public.check_in_scope as enum ('week', 'month');
create type public.alert_kind as enum ('pain_reported', 'high_fatigue_streak', 'inactive');
create type public.alert_status as enum ('open', 'acknowledged', 'resolved');

-- Where an enrollment is today: block position and week in the block. Mirrors `currentPosition`
-- (src/features/workout-session/domain/today.ts) and the drip: 28-day blocks counted from the first
-- block bought, shifted by the coach's unlock_offset, never past the last block bought nor 12; once
-- she is past her last block she stays on its week 4. No row when nothing is unlocked yet.
create function public.enrollment_position(
  starts_on date, unlock_offset integer, block_from integer, block_to integer, today date)
returns table (block_position integer, week integer)
language sql
immutable
set search_path = ''
as $$
  with d as (
    select (today - starts_on) as days,
           ((today - starts_on) / 28 + 1 + unlock_offset) as raw_drip,
           coalesce(block_from, 1) as first,
           least(coalesce(block_to, 12), 12) as last
  ), p as (
    select d.*, greatest(0, least(d.raw_drip, 12)) as drip from d where d.days >= 0
  )
  select
    case when p.first + p.drip - 1 > p.last or p.raw_drip > p.drip then least(p.first + p.drip - 1, p.last)
         else p.first + p.drip - 1 end,
    case when p.first + p.drip - 1 > p.last or p.raw_drip > p.drip then 4
         else (p.days % 28) / 7 + 1 end
  from p
  where p.drip > 0;
$$;

-- S3: one check-in per enrollment, scope, block and week. Fatigue, progress and pain are required;
-- the zones (the Stitch list, also the library's zones) are required when there was pain.
create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  scope public.check_in_scope not null,
  block_position smallint not null check (block_position between 1 and 12),
  week smallint not null check (week between 1 and 4),
  fatigue smallint not null check (fatigue between 1 and 10),
  progressed boolean not null,
  pain boolean not null,
  pain_zones text[] not null default '{}',
  notes text check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enrollment_id, scope, block_position, week),
  -- The monthly close is the same form at the end of week 4.
  check (scope = 'week' or week = 4),
  check (pain_zones <@ array['Lumbar', 'Rodilla', 'Cadera', 'Suelo pélvico', 'Hombro', 'Tobillo', 'Cuello', 'Muñeca']),
  check ((pain and cardinality(pain_zones) > 0) or (not pain and cardinality(pain_zones) = 0))
);

comment on table public.check_ins is 'Weekly or monthly close-out of a student (E7): fatigue 1-10, progress, pain and its zones.';
create index check_ins_user_idx on public.check_ins (user_id, enrollment_id, block_position, week);

create trigger set_updated_at before update on public.check_ins
  for each row execute function public.set_updated_at();

-- What identifies a check-in never changes; an upsert that repeats the same values is fine.
create function public.check_ins_freeze()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.user_id, new.enrollment_id, new.scope, new.block_position, new.week)
     is distinct from (old.user_id, old.enrollment_id, old.scope, old.block_position, old.week) then
    raise exception 'a check-in cannot change owner, enrollment, scope, block or week' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger check_ins_freeze
  before update on public.check_ins
  for each row execute function public.check_ins_freeze();

-- True when the check-in is hers, on an active enrollment of hers, for the week she is in today
-- ("editable esa semana"); a monthly check-in is only for week 4.
create function public.check_in_is_current(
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
    cross join lateral public.enrollment_position(e.starts_on, e.unlock_offset, e.block_from, e.block_to, public.access_today()) p
    where e.id = enrollment
      and p.block_position = block
      and p.week = check_week
      and (check_scope = 'week' or check_week = 4)
  );
$$;

revoke execute on function public.check_in_is_current(uuid, public.check_in_scope, integer, integer) from public, anon;
grant execute on function public.check_in_is_current(uuid, public.check_in_scope, integer, integer) to authenticated;
revoke execute on function public.enrollment_position(date, integer, integer, integer, date) from public, anon;
grant execute on function public.enrollment_position(date, integer, integer, integer, date) to authenticated;

alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon, authenticated;
-- No delete for students.
grant select on public.check_ins to authenticated;
grant insert (id, user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones, notes)
  on public.check_ins to authenticated;
grant update (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones, notes)
  on public.check_ins to authenticated;

create policy "check_ins: own rows, or staff reads all"
  on public.check_ins for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

create policy "check_ins: students check in for the current week"
  on public.check_ins for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  );

create policy "check_ins: students edit the current week"
  on public.check_ins for update to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  )
  with check (
    user_id = (select auth.uid())
    and (select public.check_in_is_current(enrollment_id, scope, block_position, week))
  );

-- S1, S4: alerts for the coach. A student never reads them. At most one is "open" per student and
-- kind; acknowledged (reviewed, not yet resolved) still counts as open, so the coach is never
-- shown the same problem twice while she is working on it. Only a resolved alert frees the slot.
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.alert_kind not null,
  payload jsonb not null default '{}',
  status public.alert_status not null default 'open',
  check_in_id uuid references public.check_ins (id) on delete set null,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  note text,
  check (status <> 'resolved' or resolved_at is not null)
);

comment on table public.alerts is 'Coach alerts (E7): pain reported, high fatigue streak, inactivity. Staff only.';
comment on column public.alerts.resolved_by is 'The staff member who resolved it; null when inactive resolved itself.';

create unique index alerts_one_open_per_kind on public.alerts (user_id, kind) where status in ('open', 'acknowledged');
create index alerts_status_idx on public.alerts (status, created_at desc);
create index alerts_check_in_idx on public.alerts (check_in_id);

alter table public.alerts enable row level security;
revoke all on public.alerts from anon, authenticated;
-- Staff change alerts only through acknowledge_alert and resolve_alert.
grant select on public.alerts to authenticated;
create policy "alerts: staff read" on public.alerts
  for select to authenticated using ((select public.is_staff()));

-- S2: one row of thresholds the staff edit. last_digest_at is for the daily email (T4).
create table public.alert_settings (
  id boolean primary key default true check (id),
  fatigue_threshold smallint not null default 8 check (fatigue_threshold between 1 and 10),
  fatigue_weeks smallint not null default 2 check (fatigue_weeks between 1 and 12),
  inactive_days smallint not null default 10 check (inactive_days between 1 and 365),
  last_digest_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.alert_settings default values;

create trigger set_updated_at before update on public.alert_settings
  for each row execute function public.set_updated_at();

alter table public.alert_settings enable row level security;
revoke all on public.alert_settings from anon, authenticated;
grant select, update on public.alert_settings to authenticated;
create policy "alert_settings: staff read" on public.alert_settings
  for select to authenticated using ((select public.is_staff()));
create policy "alert_settings: staff update" on public.alert_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

-- S1: a check-in with pain creates its alert when it is saved (or when pain or its zones change),
-- unless an alert of that kind is already open for her.
create function public.check_ins_pain_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.alerts (user_id, kind, check_in_id, payload)
  values (
    new.user_id, 'pain_reported', new.id,
    jsonb_build_object('pain_zones', to_jsonb(new.pain_zones), 'scope', new.scope, 'block_position', new.block_position, 'week', new.week))
  on conflict do nothing;
  return new;
end;
$$;

create trigger check_ins_pain_alert_insert
  after insert on public.check_ins
  for each row when (new.pain) execute function public.check_ins_pain_alert();
create trigger check_ins_pain_alert_update
  after update on public.check_ins
  for each row when (new.pain and (old.pain is distinct from new.pain or old.pain_zones is distinct from new.pain_zones))
  execute function public.check_ins_pain_alert();

revoke execute on function public.check_ins_pain_alert() from public, anon, authenticated;

-- S1, S2: the daily job. Idempotent; returns how many alerts it created or resolved. Only active
-- enrollments count (same rule as active_enrollments, for every student).
create function public.generate_alerts()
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
             (c.block_position - 1) * 4 + c.week as idx,
             row_number() over (partition by c.enrollment_id order by (c.block_position - 1) * 4 + c.week desc) as rn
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
  on conflict do nothing;
  get diagnostics n = row_count;
  changed := changed + n;

  return changed;
end;
$$;

revoke execute on function public.generate_alerts() from public, anon, authenticated;

-- S4: the coach marks an alert reviewed, or resolves it with a note.
create function public.acknowledge_alert(alert uuid)
returns public.alerts
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.alerts;
begin
  if not public.is_staff() then
    raise exception 'only staff acknowledge alerts' using errcode = 'insufficient_privilege';
  end if;
  update public.alerts
  set status = 'acknowledged', acknowledged_at = now(), acknowledged_by = (select auth.uid())
  where id = alert and status = 'open'
  returning * into result;
  if not found then
    select * into result from public.alerts where id = alert;
    if not found then
      raise exception 'alert not found' using errcode = 'P0002';
    end if;
  end if;
  return result;
end;
$$;

create function public.resolve_alert(alert uuid, resolution text)
returns public.alerts
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.alerts;
begin
  if not public.is_staff() then
    raise exception 'only staff resolve alerts' using errcode = 'insufficient_privilege';
  end if;
  if resolution is null or length(btrim(resolution)) = 0 then
    raise exception 'resolving an alert needs a note' using errcode = 'invalid_parameter_value';
  end if;
  update public.alerts
  set status = 'resolved', resolved_at = now(), resolved_by = (select auth.uid()), note = btrim(resolution)
  where id = alert and status <> 'resolved'
  returning * into result;
  if not found then
    select * into result from public.alerts where id = alert;
    if not found then
      raise exception 'alert not found' using errcode = 'P0002';
    end if;
  end if;
  return result;
end;
$$;

revoke execute on function public.acknowledge_alert(uuid) from public, anon;
revoke execute on function public.resolve_alert(uuid, text) from public, anon;
grant execute on function public.acknowledge_alert(uuid) to authenticated;
grant execute on function public.resolve_alert(uuid, text) to authenticated;

-- S1: generate_alerts() runs daily at 07:00 in Mexico City. pg_cron schedules in UTC and Mexico
-- has not observed daylight saving time since 2022, so that is 13:00 UTC all year.
create extension if not exists pg_cron;
select cron.schedule('generate-alerts', '0 13 * * *', 'select public.generate_alerts()');
