-- The daily digest claim moved the single alert_settings row with a WHERE-less UPDATE; hosted
-- Postgres (safe updates on) rejects it with "UPDATE requires a WHERE clause", so the digest
-- failed every day an alert existed (staging since 2026-12-17; production would fail on its first
-- alert). Same function with the row's primary key in the WHERE clause. Additive: replaces the
-- function only, privileges unchanged.
create or replace function public.claim_alert_digest()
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

  -- The single row (id = true): the WHERE clause is not cosmetic, hosted Postgres rejects a
  -- WHERE-less UPDATE under safe updates and the digest would fail every day it has alerts.
  update public.alert_settings set last_digest_at = claimed where id = true;
  return jsonb_build_object('previous', previous, 'claimed', claimed, 'alerts', digest_alerts, 'recipients', recipients);
end;
$$;
