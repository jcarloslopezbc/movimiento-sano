# Daily alerts digest

One email per day to all staff (coach and admin) with the alerts raised since the previous digest.
Nothing is sent when there are no new alerts. Spec: `odd/tasks/e7-check-ins.md` S6.

## How it works

1. `generate_alerts()` runs in Postgres (pg_cron) every day at 07:00 Mexico City (13:00 UTC).
2. A Coolify scheduled task calls `GET /api/cron/alerts-digest` at 07:30 Mexico City (13:30 UTC).
3. The route checks `Authorization: Bearer $CRON_SECRET`, then calls `claim_alert_digest()` with the
   service role. The claim atomically moves `alert_settings.last_digest_at`, so two concurrent calls
   never send the same alerts. If the email fails, `release_alert_digest()` restores the marker and the
   route answers 500: the next run retries the same window.

Responses: `401` wrong or missing secret; `500` `CRON_SECRET` not set (the route never opens),
`RESEND_API_KEY` missing or a failed send; `200` with `{ "alerts": n, "recipients": m, "sent": true|false }`.

## Environment (app service in Coolify)

| Variable | Notes |
| --- | --- |
| `CRON_SECRET` | Required. `openssl rand -hex 32`. |
| `RESEND_API_KEY` | Required (same key as the transfer emails). |
| `SUPABASE_SECRET_KEY` | Required (already used by the Stripe webhook). |
| `ALERTS_DIGEST_FROM` | Optional sender, default `Movimiento Sano <alertas@mail.lauravizcaya.com>`. |
| `APP_URL` | Optional; adds the link to `/admin` in the email. |

## Coolify scheduled task

In the app resource: Scheduled Tasks, Add.

- Name: `alerts-digest`
- Command (runs inside the app container, so the secret comes from its own environment):

  ```sh
  sh -c 'curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/alerts-digest'
  ```

  Use the port the container listens on. If the image has no `curl`, use
  `node -e "fetch('http://127.0.0.1:3000/api/cron/alerts-digest',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(async r=>{console.log(r.status,await r.text());process.exit(r.ok?0:1)})"`.
- Frequency: `30 13 * * *` (13:30 UTC = 07:30 Mexico City, which does not observe daylight saving time
  since 2022). Set the task timezone to UTC, or use `30 7 * * *` with `America/Mexico_City`.
- Container: the app.

`curl -f` makes the task fail on 401 and 500, so Coolify shows the failure.

## Check it

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" https://<app-domain>/api/cron/alerts-digest
```

Without the header the answer is `401`. A second call right after a send answers `200` with `"alerts": 0`.
