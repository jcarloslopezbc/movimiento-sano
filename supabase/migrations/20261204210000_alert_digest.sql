-- Daily alert digest (odd/tasks/e7-check-ins.md T4, S6): "Resumen diario por correo (Resend) a todo el
-- staff, solo con alertas nuevas desde el anterior." The route /api/cron/alerts-digest calls these
-- functions with the service role; nobody else can. The "since the last digest" marker is
-- alert_settings.last_digest_at (created in the check-ins migration).

-- Atomically claims the window (previous digest, now] and returns what to send: the alerts raised in
-- it that are not resolved yet (the first digest covers every unresolved alert) and the staff emails.
-- The row lock makes concurrent calls take turns, so two calls never claim the same alerts.
create function public.claim_alert_digest()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous timestamptz;
  claimed timestamptz;
  digest_alerts jsonb;
  recipients jsonb;
begin
  select s.last_digest_at into strict previous from public.alert_settings s for update;
  claimed := greatest(clock_timestamp(), coalesce(previous, '-infinity'::timestamptz));

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'kind', a.kind, 'student', coalesce(nullif(btrim(p.display_name), ''), u.email),
           'payload', a.payload, 'created_at', a.created_at) order by a.created_at), '[]')
    into digest_alerts
  from public.alerts a
  left join public.profiles p on p.user_id = a.user_id
  left join auth.users u on u.id = a.user_id
  where a.status <> 'resolved'
    and a.created_at <= claimed
    and (previous is null or a.created_at > previous);

  -- Nothing to send: leave the marker alone so the next digest still covers this window.
  if jsonb_array_length(digest_alerts) = 0 then
    return jsonb_build_object('previous', previous, 'claimed', null, 'alerts', digest_alerts, 'recipients', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(u.email order by u.email), '[]') into recipients
  from public.profiles p
  join auth.users u on u.id = p.user_id
  where p.role in ('coach', 'admin') and u.email is not null and u.email <> '';

  update public.alert_settings set last_digest_at = claimed;
  return jsonb_build_object('previous', previous, 'claimed', claimed, 'alerts', digest_alerts, 'recipients', recipients);
end;
$$;

-- Gives the window back when the email could not be sent, so the next digest retries it. Does
-- nothing if a later digest already moved the marker.
create function public.release_alert_digest(previous timestamptz, claimed timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.alert_settings set last_digest_at = previous where last_digest_at = claimed;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke execute on function public.claim_alert_digest() from public, anon, authenticated;
revoke execute on function public.release_alert_digest(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_alert_digest() to service_role;
grant execute on function public.release_alert_digest(timestamptz, timestamptz) to service_role;
