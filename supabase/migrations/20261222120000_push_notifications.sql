-- Push notifications (odd/tasks/push-notifications.md S1, S2, S5): device subscriptions, the
-- in-app inbox that is the source of truth, and one delivery row per notification and device so a
-- retry never pushes twice. Additive only: new tables, no existing data changes.

-- One Web Push endpoint per device and account. The endpoint is a capability URL: RLS never lets
-- staff read anyone's subscriptions, and no client writes here directly (only the RPCs below).
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 12 and 2048),
  p256dh text not null check (char_length(p256dh) between 16 and 512),
  auth text not null check (char_length(auth) between 8 and 512),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  last_success_at timestamptz,
  failure_count integer not null default 0,
  disabled_at timestamptz
);

comment on table public.push_subscriptions is
  'Web Push endpoint per device and user (push-notifications S1, S5). Written only through register/unregister RPCs.';

create index push_subscriptions_user_idx on public.push_subscriptions (user_id) where disabled_at is null;

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;

create policy "push_subscriptions: own select" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

-- Register or refresh this device for the signed-in user. An endpoint that was registered to
-- another account moves to the new one (a shared phone's last sign-in owns the device), and at
-- most five devices are kept per user so old registrations cannot grow forever.
create function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) not between 12 and 2048 then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;
  if p_p256dh is null or char_length(p_p256dh) not between 16 and 512
    or p_auth is null or char_length(p_auth) not between 8 and 512 then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_user, p_endpoint, p_p256dh, p_auth, nullif(left(coalesce(p_user_agent, ''), 300), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        disabled_at = null,
        failure_count = 0,
        updated_at = clock_timestamp();

  -- A device that changed hands never delivers the previous owner's queued notices.
  delete from public.notification_deliveries d
  using public.notifications n, public.push_subscriptions s
  where d.notification_id = n.id
    and d.subscription_id = s.id
    and s.endpoint = p_endpoint
    and n.user_id <> v_user
    and d.status = 'pending';

  delete from public.push_subscriptions
  where user_id = v_user
    and id not in (
      select id from public.push_subscriptions
      where user_id = v_user
      order by updated_at desc, id
      limit 5
    );
end;
$$;

-- Drop this device (sign-out). Only the owner's row for that endpoint goes away.
create function public.unregister_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions
  where user_id = (select auth.uid()) and endpoint = p_endpoint;
end;
$$;

-- Drop every device of the signed-in user (global sign-out: a shared phone must stop receiving).
create function public.delete_my_push_subscriptions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions where user_id = (select auth.uid());
end;
$$;

revoke all on function public.register_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.unregister_push_subscription(text) from public, anon;
revoke all on function public.delete_my_push_subscriptions() from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.unregister_push_subscription(text) to authenticated;
grant execute on function public.delete_my_push_subscriptions() to authenticated;

-- Inbox: one row per recipient. It is the source of truth for every notice; a push is only the
-- bell. Written by the server (service role); read by its recipient; marked read through the RPCs
-- below, which always stamp the server's time.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  audience text not null check (audience in ('student', 'staff')),
  kind text not null check (kind ~ '^[a-z_]+\.[a-z_]+$'),
  title text not null check (char_length(title) between 1 and 90),
  body text not null check (char_length(body) between 1 and 240),
  url text not null check (url ~ '^/(app|admin)(/|$)' and char_length(url) <= 300),
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  dedup_key text check (char_length(dedup_key) <= 200),
  data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedup_key)
);

comment on table public.notifications is
  'In-app inbox for students and staff (push-notifications S1, S2). A student only ever sees her own rows.';

create index notifications_inbox_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

create policy "notifications: own select" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

create function public.mark_notification_read(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications
  set read_at = now()
  where id = p_id and user_id = (select auth.uid()) and read_at is null;
end;
$$;

create function public.mark_all_notifications_read()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications
  set read_at = now()
  where user_id = (select auth.uid()) and read_at is null;
end;
$$;

revoke all on function public.mark_notification_read(uuid) from public, anon;
revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- One row per (notice, device). The server creates a row for each active subscription and claims
-- due rows with a two-minute lease, so the inline send after a response and the cron sweep cannot
-- push the same notice twice.
create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'dropped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, subscription_id)
);

comment on table public.notification_deliveries is
  'Push delivery state per notice and device (push-notifications S5). Service role only.';

create index notification_deliveries_due_idx on public.notification_deliveries (next_attempt_at)
  where status = 'pending';

alter table public.notification_deliveries enable row level security;
revoke all on public.notification_deliveries from anon, authenticated;

create function public.claim_notification_deliveries(p_limit integer default 25)
returns table (
  delivery_id uuid,
  notification_id uuid,
  subscription_id uuid,
  attempts integer,
  user_id uuid,
  audience text,
  kind text,
  priority text,
  title text,
  body text,
  url text,
  dedup_key text,
  created_at timestamptz,
  endpoint text,
  p256dh text,
  auth text
)
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    select d.id
    from public.notification_deliveries d
    join public.notifications n on n.id = d.notification_id
    join public.push_subscriptions s on s.id = d.subscription_id
    where d.status = 'pending'
      and d.next_attempt_at <= now()
      -- The device must still belong to the notice's recipient and still be live (R3-001, R3-003).
      and s.user_id = n.user_id
      and s.disabled_at is null
    order by d.next_attempt_at, d.created_at
    limit least(greatest(coalesce(p_limit, 25), 1), 200)
    for update of d skip locked
  ),
  leased as (
    update public.notification_deliveries d
    set attempts = d.attempts + 1,
        next_attempt_at = now() + interval '2 minutes',
        updated_at = now()
    from claimed c
    where d.id = c.id
    returning d.id, d.notification_id, d.subscription_id, d.attempts
  )
  select l.id,
         l.notification_id,
         l.subscription_id,
         l.attempts,
         n.user_id,
         n.audience,
         n.kind,
         n.priority,
         n.title,
         n.body,
         n.url,
         n.dedup_key,
         n.created_at,
         s.endpoint,
         s.p256dh,
         s.auth
  from leased l
  join public.notifications n on n.id = l.notification_id
  join public.push_subscriptions s on s.id = l.subscription_id
  order by n.created_at, l.id;
$$;

revoke all on function public.claim_notification_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(integer) to service_role;
