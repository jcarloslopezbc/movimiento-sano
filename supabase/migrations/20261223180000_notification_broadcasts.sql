-- Dashboard informational messages (odd/tasks/push-notifications.md T9a: S3): the broadcast rows
-- the staff composer writes (T9b) and the service-role cron sweep delivers as `student.message`
-- notices — one per student per Mexico City day. Additive only: a new table and two definer
-- functions; the service role writes `status`, `sent_at` and `recipients_count` directly (RLS
-- bypassed, no update grant for clients).

create table public.notification_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 160),
  url text not null default '/app/avisos' check (url ~ '^/app(/|$)' and char_length(url) <= 300),
  audience jsonb not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  recipients_count integer check (recipients_count is null or recipients_count >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.notification_broadcasts is
  'One informational message written by staff (push-notifications T9a: S3): audience jsonb for broadcast_recipients, delivered by the cron as a student.message notice.';

-- The due rows the every-minute sweep reads; sent and cancelled rows fall out of the index.
create index notification_broadcasts_due_idx
  on public.notification_broadcasts (scheduled_at)
  where status = 'scheduled';

create trigger set_updated_at before update on public.notification_broadcasts
  for each row execute function public.set_updated_at();

-- Staff write their own rows (insert with own created_by) and read them all; nobody edits a
-- broadcast from a client — the cron marks it sent with the service role.
alter table public.notification_broadcasts enable row level security;
revoke all on public.notification_broadcasts from anon, authenticated;
grant select, insert on public.notification_broadcasts to authenticated;

create policy "notification_broadcasts: staff select" on public.notification_broadcasts
  for select to authenticated using ((select public.is_staff()));

create policy "notification_broadcasts: staff insert own" on public.notification_broadcasts
  for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()));

-- The audience the staff picked, resolved to user ids. Staff and the service-role cron may call
-- it (a caller with no JWT is the cron); a signed-in non-staff cannot. Every branch deduplicates
-- and a malformed audience raises 22023 so the composer can show the error.
create function public.broadcast_recipients(p_audience jsonb)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_program uuid;
  v_user uuid;
  v_days numeric;
begin
  if (select auth.uid()) is not null and not public.is_staff() then
    raise exception 'staff only' using errcode = 'insufficient_privilege';
  end if;

  if p_audience is null or jsonb_typeof(p_audience) <> 'object' then
    raise exception 'audience must be an object' using errcode = '22023';
  end if;
  v_kind := p_audience ->> 'kind';

  if v_kind = 'all' then
    return query
      select distinct p.user_id
      from public.profiles p
      where p.role = 'student';
  elsif v_kind = 'program' then
    if p_audience ->> 'program_id' is null
      or (p_audience ->> 'program_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'program_id must be a uuid' using errcode = '22023';
    end if;
    v_program := (p_audience ->> 'program_id')::uuid;
    return query
      select distinct e.user_id
      from public.enrollments e
      where e.program_id = v_program
        and e.status = 'active';
  elsif v_kind = 'not_started' then
    return query
      select distinct e.user_id
      from public.enrollments e
      where e.status = 'active'
        and e.starts_on > public.access_today();
  elsif v_kind = 'finished' then
    return query
      select distinct e.user_id
      from public.enrollments e
      where e.finished_on is not null;
  elsif v_kind = 'inactive' then
    if p_audience -> 'days' is null
      or jsonb_typeof(p_audience -> 'days') <> 'number'
      or (p_audience ->> 'days')::numeric <> floor((p_audience ->> 'days')::numeric)
      or (p_audience ->> 'days')::numeric < 1
      or (p_audience ->> 'days')::numeric > 365 then
      raise exception 'days must be an integer between 1 and 365' using errcode = '22023';
    end if;
    v_days := (p_audience ->> 'days')::numeric;
    return query
      select distinct e.user_id
      from public.enrollments e
      where e.status = 'active'
        and not exists (
          select 1
          from public.workout_sessions s
          where s.user_id = e.user_id
            and s.completed_at is not null
            and s.completed_at >= now() - make_interval(days => v_days::int)
        );
  elsif v_kind = 'membership_expiring' then
    return query
      select distinct m.user_id
      from public.memberships m
      where m.status = 'active'
        and m.user_id is not null
        and m.ends_on between public.access_today() and public.access_today() + 7;
  elsif v_kind = 'student' then
    if p_audience ->> 'user_id' is null
      or (p_audience ->> 'user_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'user_id must be a uuid' using errcode = '22023';
    end if;
    v_user := (p_audience ->> 'user_id')::uuid;
    return query
      select p.user_id
      from public.profiles p
      where p.user_id = v_user
        and p.role = 'student';
  else
    raise exception 'unknown audience kind' using errcode = '22023';
  end if;
end;
$$;

-- Staff only (an authenticated is_staff caller): the composer's cancel button on a scheduled
-- broadcast. False when the row is not scheduled (already sent or cancelled) or does not exist.
create function public.cancel_broadcast(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer := 0;
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = 'insufficient_privilege';
  end if;
  update public.notification_broadcasts
  set status = 'cancelled'
  where id = p_id
    and status = 'scheduled';
  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

revoke all on function public.broadcast_recipients(jsonb) from public, anon, authenticated;
revoke all on function public.cancel_broadcast(uuid) from public, anon, authenticated;
grant execute on function public.broadcast_recipients(jsonb) to authenticated, service_role;
grant execute on function public.cancel_broadcast(uuid) to authenticated;
