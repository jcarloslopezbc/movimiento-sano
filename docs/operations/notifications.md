# Push notifications (PWA)

Students get a notice when something of theirs needs an action in the app or in their program
(confirmed or rejected payment, new week published, review answered, membership), when Stripe
could not collect her membership charge (an urgent notice: she has to update her card), and staff
get the
operational notices (sale or enrollment, a bank transfer that needs validation, a technique review
whose answer is due, a student who reported pain). The in-app inbox (`/app/avisos`, `/admin`) is the
source of truth: a notice is recorded there first, and the push is only the bell that rings. The
inbox badge and the nav badge read the same exact unread count — never one capped at the latest 50
rows — so "Marcar todas como leídas" never hides while the badge is non-zero. Push
delivery never runs inside the payment path — the notice is recorded after the payment or action is
already stored, and the cron sweep retries whatever a crashed request left. Spec:
`odd/tasks/push-notifications.md` S1-S5.

## How it works

1. A trigger records a notice in `notifications` (one row per staff member or student, with a dedup
   key), and `notification_deliveries` gets one row per live device.
2. The server sends the push right after the response (`after()`), and a Coolify scheduled task
   calls `GET /api/cron/notifications` every minute as the safety net: it dispatches due deliveries
   (retries with backoff, notices queued for the morning, anything a crashed request left), and it
   creates the due notices — for staff: transfer reminders, reported pain, reviews to answer; for
   the student: her program start (today or the day before), a welcome updated after her last
   visit, her membership ending within 7 days or ended yesterday, her bank transfer still pending
   after 48 h, her finished week (check-in, step to the next week, or both — one combined notice,
   nothing when there is nothing left to do), the week she is currently on becoming published
   (stamped `weeks.published_at` in the last 24 h and still readable), her finished block of a
   program sold by progress
   (yesterday or earlier, no other active enrollment of that program, a block left to buy) and her
   technique reviews: the upload reminder for a paid review still waiting for her video 48 h after
   the payment, and the notice that Laura answered a review (last 7 days — the answer also goes
   out by email). The same sweep delivers the dashboard broadcasts (see below).
3. Dedup keys (`transfer-reminder:<payment_id>:<YYYY-MM-DD>`, `alert:<alert_id>`,
   `review-due:<review_id>`, and for the student `program-start:<enrollment_id>` /
   `program-start-tomorrow:<enrollment_id>`, `welcome:<program_id>:<welcome_updated_at>`,
   `membership-expiring:<membership_id>:<ends_on>` / `membership-ended:<membership_id>:<ends_on>`,
   `transfer-pending-student:<payment_id>`, `week-done:<enrollment_id>:<block_position>:<week>`,
   `block-finished:<enrollment_id>`, `week-published:<week_id>:<user_id>`, `review-upload:<review_id>`, `review-answered:<review_id>`, `broadcast:<broadcast_id>:<user_id>` and `membership-invoice-failed:<invoice_id>`) make the minute-by-minute scan safe: the store upserts
   with `ON CONFLICT (user_id, dedup_key) DO NOTHING`, so a repeated run records nothing new. A
   pending transfer unresolved for more than 24 h gets one staff reminder per day, created only
   from 08:00 Mexico City so it lands with the morning and not at midnight; the student's own
   transfer notice is one per payment, ever, at 48 h; a finished week is one notice per
   enrollment, block and week, ever; a finished block is one notice per enrollment, ever; the
   week-published notice is one per week and student, ever (it fires only for stamps inside the
   last 24 h, and only while the week is actually readable); the review upload reminder and the review answered notice are one per review, ever (the upload
   reminder fires once she is 48 h past `paid_at` — the column the payment webhook stamps — and
   the answered notice only for answers inside the last 7 days, so answers from before the rule
   never fire in a burst). The failed-charge notice of a membership is one per Stripe invoice, ever:
   Stripe retries the webhook delivery and repeats the attempt while the card keeps failing, and
   all of those share the invoice's dedup key. It is urgent, so unlike the calendar and membership
   sweeps it rings immediately — she has to act on her card — instead of waiting for 08:00 Mexico
   City. Dead
   subscriptions (the push service answering 404/410) are marked dropped and disabled.

## How the dispatch and the daily cap behave

- The claim: every `claim_notification_deliveries` run holds a 10-minute lease on the rows it claims
  (`next_attempt_at` moves 10 minutes ahead and the row stays pending), so the inline send and the
  every-minute cron never push the same notice twice while a batch of up to 50 sequential sends
  (10 s timeout each) is still running.
- Per-delivery isolation: one failing store write or one throwing sender never aborts the batch —
  the remaining deliveries still go out, the failure is logged with the delivery id, and the totals
  keep describing the pushes that really happened. A sender that throws (instead of answering
  `{ ok: false }`) is treated as a temporary failure and goes through the same retry backoff
  (1, 5, 30, 120, 480 minutes; five attempts, then the delivery is marked failed for good).
- The 2-per-day student cap counts pushes that were actually queued: a regular notice recorded
  while the student had no device — or one the cap already skipped — never consumes the quota, so
  she keeps both regular pushes of that day while the inbox rows always land.

## Dashboard broadcasts (T9a)

The staff write an informational message from the dashboard (title, body and deep link, plus the
audience) and the cron delivers it. The composer UI is T9b; the data layer is live today.

- Who sends: the staff member writes the row (`notification_broadcasts`, insert with her own
  `created_by`), the every-minute sweep reads the due scheduled rows (at most 20 per run, oldest
  first) and sends each recipient a `student.message` notice through the regular store path, so
  the inbox row records who sent it. The service role then marks the broadcast `sent` with
  `sent_at` and the `recipients_count` (how many students that run actually reached). Nobody edits
  a broadcast from a client; `cancel_broadcast` (staff) flips a scheduled row to `cancelled` and
  answers whether a row changed.
- Audience kinds (`broadcast_recipients(p_audience jsonb)`, staff or service role, deduplicated,
  `22023` on malformed input): `{"kind":"all"}` (every student profile), `{"kind":"program",
  "program_id":…}` (active enrollments of that program), `{"kind":"not_started"}` (active
  enrollments starting after today), `{"kind":"finished"}` (enrollments with `finished_on`),
  `{"kind":"inactive","days":N}` (1–365: active students with no completed session in the last N
  days), `{"kind":"membership_expiring"}` (active memberships ending within 7 days) and
  `{"kind":"student","user_id":…}` (one student).
- No daily per-student rule: a staff message always reaches its whole audience (the phone is still
  protected by the 2 regular pushes/day cap and quiet hours; the inbox row always lands).
  since `cdmxDayStart` is skipped, no matter which broadcast it came from — two broadcasts due in
  the same minute never double-send, and a second broadcast the same day reaches only the students
  the first one did not touch.
- Priority: `student.message` is `normal`, so quiet hours (21:00–08:00 CDMX) and the 2-push-per-day
  cap apply to the push; the inbox row always lands. The dedup key
  `broadcast:<broadcast_id>:<user_id>` keeps a rerun — or the retry after a failed mark-sent, which
  deliberately leaves the row scheduled — from recording the same message twice: the next minute
  the sweep retries the scheduled row, the already-notified students come out of both the dedup
  upsert and the one-per-day rule empty, and the count the row finally records stays truthful.

The cron answers `200` with a JSON summary even when a section fails (the next minute retries it):

```json
{ "dispatched": 3, "retried": 1, "dropped": 2, "reminders": 2, "alerts": 1, "reviewsDue": 0, "studentStarts": 1, "studentWelcome": 0, "studentMemberships": 1, "studentTransfers": 1, "studentWeeks": 0, "studentWeeksPublished": 0, "studentBlocks": 0, "studentReviewUploads": 0, "studentReviewAnswers": 0, "broadcasts": 2, "skipped": [], "errors": [] }
```

`dispatched`/`retried`/`dropped` are the delivery sweep's totals; `reminders`, `alerts` and
`reviewsDue` are the staff notices the run sent for, `studentStarts`, `studentWelcome`,
`studentMemberships`, `studentTransfers`, `studentWeeks`, `studentWeeksPublished`,
`studentBlocks`, `studentReviewUploads`
and `studentReviewAnswers` the student notices it
created, and `broadcasts` the broadcast messages it processed (the dedup key is what keeps a
repeated run from recording the same notice twice). `skipped` reports sections that did
nothing on purpose —
missing VAPID keys, or the transfer reminders waiting for 08:00 Mexico City — and `errors` the
sections that failed, with the status still 200. The route answers `500` only when it cannot run at
all: `CRON_SECRET` not set (before that it is `500` for every request, never open), a wrong secret
is `401`, or the collaborators could not be built. Watch the summary in the Coolify scheduled-task
logs (`curl -fsS` fails the task on 401/500, not on a section error).

## Dashboard messages (T9b)

The composer for the messages of the previous section lives in `/admin/mensajes` (panel entry
"Mensajes"). The staff writes the title (60) and the body (160 characters), an optional deep link
that must be an `/app` path (default `/app/avisos`), and picks the audience from the same kinds the
database resolves: everyone, one program, not started yet, finished, inactive N days (1–365),
membership expiring or one student found by email. "Ver audiencia" counts the recipients through
`broadcast_recipients` and shows a phone-like preview of the notice; the send stays disabled until
that count was seen and the confirmation checkbox ("… y no se puede deshacer") is ticked.

- Sending never delivers: the row is written `scheduled` and the every-minute cron delivers it when
  `scheduled_at` is due — "Enviar ahora" reaches its audience within a minute, "Programar" takes a
  date-time read as America/Mexico_City wall clock and must be in the future.
- Delivery follows the T9a rules: inbox always, push
  under the quiet-hours and 2-per-day caps, `recipients_count` records what the run reached.
- The history under the composer shows the latest 50 with their status (Programado/Enviado/
  Cancelado) and, once sent, how many students got it. "Cancelar" is only offered while scheduled
  and flips the row to `cancelled` through `cancel_broadcast`; a sent or cancelled row can no longer
  change.

## Environment (app service in Coolify)

| Variable | Notes |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Required for push. `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | Required for push (the private one of the same pair). |
| `VAPID_SUBJECT` | Contact for the push service, as a `mailto:` URL (e.g. `mailto:lauravizcaya@movimientosano.online`). |
| `CRON_SECRET` | Required (already used by the alerts digest). |
| `SUPABASE_SECRET_KEY` | Required (already used by the Stripe webhook). |

Generate the VAPID pair once (`npx web-push generate-vapid-keys`) and set the three variables in
Coolify. They are read server-side per request — one Docker image serves every environment and they
are never `NEXT_PUBLIC_*`. To rotate them: generate a new pair, set both new values in Coolify,
restart the app (the keys are read per request, no build is needed), and leave the old pair valid
for a day or two if the push service still accepts it; every subscription keeps working because the
subscription itself is independent of the VAPID keys. `.env.example` still needs these three lines
(`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) added by hand.

When the keys are absent, nothing breaks: notices keep landing in the inbox, the cron reports
`"skipped": ["push delivery: VAPID keys are not configured…"]` and no delivery is attempted or
claimed as sent.

## Coolify scheduled task

In the app resource: Scheduled Tasks, Add.

- Name: `notifications-cron`
- Command (runs inside the app container, so the secret comes from its own environment):

  ```sh
  sh -c 'curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/notifications'
  ```

  Use the port the container listens on. If the image has no `curl`, use
  `node -e "fetch('http://127.0.0.1:3000/api/cron/notifications',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(async r=>{console.log(r.status,await r.text());process.exit(r.ok?0:1)})"`.
- Frequency: `* * * * *` (every minute; the sweep is cheap when nothing is due and the dedup keys
  make overlaps harmless). Set the task timezone to UTC — the hour rules inside the sweep are
  already Mexico City.
- Container: the app.

## Devices and iOS

- A device registers itself from the permission card in the app; "Enviar aviso de prueba" sends a
  test notice to that phone alone, so a student can confirm it works before anything real happens.
- iOS only shows pushes inside the installed PWA (iOS 16.4+); otherwise the app shows the install
  guide instead of the permission prompt. Sign-out deletes that device's subscription (and the
  user's subscriptions), so a shared phone stops receiving.
- Subscriptions the push service answers 404/410 (uninstalled, cleared data) are pruned: the
  delivery is dropped and the subscription disabled, so they are never retried again.

## Check it

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" https://<app-domain>/api/cron/notifications
```

Without the header the answer is `401`; with it, `200` and the summary above (twice in a row in the
same minute answers the same counts for deliveries, while the dedup keys keep the notices at one
per fact).

## Known gaps (not in this phase)

- F3 student calendar, week and review rules delivered (T7a, T7b, T7b2, T7c): program start
  today/tomorrow,
  welcome updated after her last visit, membership expiring within 7 days (skipped while
  `auto_renew`) or ended yesterday, her pending transfer after 48 h, her finished week (one
  combined notice for the check-in and the step to the next week — the same rules the app applies:
  the stored position of `program_positions`, the routine days of her level across every published
  version of the block, the completed sessions, the week's check-in, and a next week that exists
  and is published over `weeks.is_published`), her finished block of a progress program, the
  upload reminder for a paid review still `awaiting_upload` 48 h after `paid_at`, the notice that
  Laura answered her review (`answered_at` inside the last 7 days; the answer also goes out by
  email, the push complements it), and the week she is currently on becoming published
  (`student.week_published`): a migration adds `weeks.published_at`, stamped by a trigger when a
  week is inserted published or moves unpublished -> published and never overwritten afterwards
  (rows published before the column stay null, so nothing fires retroactively), and the sweep
  notifies active students whose current position points at a week stamped in the last 24 h that
  is still readable (`program_week_published`, read in batch over the weeks row's `is_published`
  instead of one rpc per student); and her membership charge failing (T8): when Stripe reports
  `invoice.payment_failed` on the webhook, the owner of the membership the failed subscription
  belongs to (`memberships.stripe_subscription_id`) gets `student.membership_payment_failed` —
  "No pudimos cobrar tu membresía", urgent, pointing at `/app/cuenta`.
- The week-done sweep evaluates at most 100 active enrollments per run (oldest students first,
  ordered by `user_id`); the rest wait for the following runs, and the dedup key keeps any overlap
  harmless. The block-finished sweep reads at most 100 finished enrollments per run, and the
  week-published sweep the same 100 active enrollments per run.
- The dashboard broadcast flow (T9a) is delivered end to end: the `notification_broadcasts` table
  with staff RLS (select all, insert own `created_by`, no update/delete grants), the
  `broadcast_recipients` audience RPC and `cancel_broadcast`; the catalog kind `student.message`
  (data `{ title, body, url }`, normal priority, the given text trimmed and fitted, the link gated
  inside `/app`); and the sweep section that delivers due broadcasts with the dedup key
  `broadcast:<broadcast_id>:<user_id>` and `createdBy` on every inbox row. The composer UI
  (`/admin/mensajes`: audience picker with preview, schedule in CDMX, history, cancel) is T9b —
  until then a broadcast can only be created by inserting the row directly, and the sweep
  delivers it like any other.
- The failed-charge notice (T8) needs a user action in the Stripe dashboard: the webhook endpoint
  must have the `invoice.payment_failed` event enabled (along with `checkout.session.completed`,
  `invoice.paid`, `customer.subscription.updated` and `customer.subscription.deleted`), or Stripe
  never sends it and no student ever hears about a failed charge.
- The failed-charge notice fires for `card_recurring` memberships only: transfer and prepaid
  memberships have no Stripe subscription, so there is no `invoice.payment_failed` for them and
  nothing to resolve in `memberships.stripe_subscription_id`.

## Rollout to production

The notifications feature reached production in the release that carried the migrations below.
Before tagging, the release commit is `main` with its `Publish image` run green (the release
promotes `sha-<short7>` of that commit; nothing is rebuilt).

Pending migrations applied by `release.yml` (`migrate-production`):

1. `20261222120000_push_notifications.sql` — subscriptions, inbox, deliveries.
2. `20261223090000_claim_alert_digest_safe_update.sql` — daily alerts digest UPDATE with a WHERE.
3. `20261223150000_week_published_at.sql` — `weeks.published_at` trigger for the week-published notice.
4. `20261223180000_notification_broadcasts.sql` — dashboard messages table, audiences, cancel.
5. `20261223200000_notification_claim_lease.sql` — 10-minute delivery claim lease.

Production checklist (state prepared 2026-12-23, before the release):

- Coolify production app (`movimiento-sano-production`): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` (`mailto:lauravizcaya@movimientosano.online`), `CRON_SECRET`, `RESEND_API_KEY`
  and `APP_URL` are set; the `alerts-digest` task is enabled.
- Coolify scheduled task `notifications` (every minute, same command as `alerts-digest` with
  `/api/cron/notifications`) exists **disabled** so it does not 404 before the deploy.
- Stripe: the **production** webhook endpoint (`https://app.lauravizcaya.com/api/stripe/webhook`)
  must have `invoice.payment_failed` enabled (the staging endpoint already does).

Release steps (when the team decides to deploy):

1. `git fetch origin && git checkout main && git pull --ff-only`
2. Wait for `Publish image` on that commit to be green.
3. `git tag v1.5.0 <commit on main> && git push origin v1.5.0`
4. Watch the `Release to production` run (check, migrate-production, deploy-production, health).
5. In Coolify, enable the production `notifications` task and execute it once: expect `200` with
   `"errors": []` and `"skipped": []` (no skipped reason means the VAPID keys are visible to the app).
6. Smoke test on production: `/api/health` 200; from `/admin/avisos` send a test notice to a staff
   device; from `/admin/mensajes` send a test broadcast to the admin account and see it in `/app/avisos`.
