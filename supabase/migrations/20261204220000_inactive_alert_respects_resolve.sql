-- E7 review follow-up (odd/tasks/e7-check-ins.md L10-L11): generate_alerts() reopened an inactive
-- alert the coach had resolved by hand while the same gap persisted. Same function otherwise.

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

revoke execute on function public.generate_alerts() from public, anon, authenticated;
