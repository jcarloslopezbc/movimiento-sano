-- The claim lease was two minutes, but the dispatcher processes its batch sequentially and a batch
-- of up to 50 pushes (10 s timeout each) can take far longer than that; a batch still running could
-- then be re-claimed by the next cron run and the same notice pushed twice (T1 R3-002, T2 R4-002).
-- Ten minutes covers the slowest batch. Additive: replaces the function only, privileges unchanged.
create or replace function public.claim_notification_deliveries(p_limit integer default 25)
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
        next_attempt_at = now() + interval '10 minutes',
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
