# Push notifications (PWA)

Objective: tell the student when she has an action waiting in the app or in her program, let staff
send an informational message from the dashboard, and notify staff of a sale/enrollment and of a
pending bank transfer that needs validation.
Branch: feat/push-notifications. Delivery: PRs per phase. Runners: vitest, pgTAP (`supabase test db`), Playwright.
Scope of this branch: F1 + F2 only (L4). F3 (student calendar rules) and F4 (dashboard messages) are
recorded as pending.

## Specs

- S1 Student action notices: "indicarle a la alumna que tiene que hacer alguna accion en la app od entro de su programa".
  Every notice carries the deep link to the screen where she acts. The in-app inbox is the source
  of truth (a notice stays there even if push fails, is denied or the phone is off); push is only the
  bell. No student push between 21:00 and 08:00 America/Mexico_City (queued for the morning) except
  the ones she caused herself (payment confirmed/rejected). At most 2 student notices per day, dedup
  key per fact, and no health data in the push payload (it shows on the lock screen).
- S2 Staff operational notices: "que el admin o personals del staff puedan recibis notificaciones de una venta o inscripcion y cuando se necesita validar un pago por transferencia".
  Delivered immediately 24/7 (L4). Pending transfer gets a daily 08:00 reminder while it stays
  unresolved. Staff have a bell in `/admin` and an inbox.
- S3 Dashboard informational message: "enviar tambien un mnesaje informativo desde el dashboard".
  Pending (T9, F4). Goes to inbox + push; audience picked from real data with a preview count.
- S4 Scope and channels accepted by the user (L4): "F1 + F2 (base + staff)", "No por ahora: bandeja + push",
  "Inmediatos 24/7", "Sí, arrancá con F1 + F2". No email fallback in this branch.
- S5 Extras included in the accepted plan (L2): a "send a test notice" action per device; iOS push
  only in the installed PWA (iOS 16.4+), otherwise the install guide is shown; sign-out deletes the
  device subscription (and the user's subscriptions) so a shared phone stops receiving; dead
  subscriptions (404/410) are pruned; VAPID secrets read server-side per request (never `NEXT_PUBLIC_*`);
  crons use the existing `CRON_SECRET` pattern and run from Coolify; sending never runs inside the
  payment path (record first, push after the response).

## Tasks

- [x] T1 S1,S2,S4 Migration (`push_subscriptions`, `notifications`, `notification_deliveries`, RLS, RPCs) and pgTAP. Route: inline. Risk: item 2 (new RLS policies, push endpoints are capability secrets).
- [x] T2 S1,S2,S4,S5 Notifications feature core: `Notifier` port, kind catalog and templates, Supabase repositories, web-push adapter (VAPID), dedup and quiet hours. Route: inline. Risk: item 5 (new dependency `web-push`, VAPID secrets).
- [x] T3 S1,S4,S5 Service worker `push`/`notificationclick`, permission activation UI + test notice, `/app/avisos` inbox with badge, subscription delete on sign-out. Route: inline. Risk: item 5 (service worker change ships to every installed PWA).
- [x] T4 S2,S5 Staff triggers: sale/enrollment (Stripe webhook, confirmed transfer, manual enrollment, membership), pending transfer validation (in-app and guest), technique review to answer, reported pain; student payment confirmed/rejected. Route: inline. Risk: item 1/6 (touches the payment webhook path; a failure must never roll back a recorded payment).
- [x] T5 S2,S5 `/api/cron/notifications` (dispatch, retries, dead-subscription pruning, daily pending-transfer reminder) and `docs/operations/notifications.md`. Route: inline. Risk: item 5 (new Coolify scheduled tasks).
- [x] T6 S2 Staff bell + inbox in `/admin`, close checks (pgTAP, vitest, e2e, typecheck, lint, build). Route: inline. Risk: none.
- [ ] T7 S1 F3 student calendar rules (check-in, advance week, published week, program start, new welcome, finished block, review upload/answer, membership). Pending: waits for user approval of F3.
- [ ] T8 S4 Membership payment failure notice in the Stripe webhook (`invoice.payment_failed`). Pending: waits for F3 and the Stripe event being enabled.
- [ ] T9 S3 F4 dashboard messages composer (audience, preview, schedule, history, caps). Pending: waits for user approval of F4.

## Log

- L1 (2026-12-21): user: "Hay que continuar con las notificaciones push de la pwa, antes de implementar algo, el objetivo principal de las notificaciones quiero que sea para indicarle a la alumna que tiene que hacer alguna accion en la app od entro de su programa, enviar tambien un mnesaje informativo desde el dashboard, tambien que el admin o personals del staff puedan recibis notificaciones de una venta o inscripcion y cuando se necesita validar un pago por transferencia, con esta idea y algunas mas que tu considweras necesarias y de valor, arma un plan o una propuesta antes de implementar algo"
- L2 (2026-12-21): proposal delivered (catalog of 17 notices, architecture, phases F1-F5, risk, non-goals). Accepted extras: inbox as source of truth; push as bell; catalog includes payment confirmed/rejected for the student, technique review to answer and reported pain for staff, published week, welcome update, finished block, membership; privacy (no health data in payload); quiet hours 21:00-08:00 CDMX for students; max 2/day; dedup keys; VAPID read server-side per request; `after()`/cron dispatch so payments never depend on push; sign-out wipes subscriptions; test-notice button; docs + pgTAP + e2e.
- L3 (2026-12-22): user answers on the plan: "F1 + F2 (base + staff)"; "No por ahora: bandeja + push"; "Inmediatos 24/7".
- L4 (2026-12-22): user approved starting F1 + F2: "Sí, arrancá con F1 + F2".
- L5 (2026-12-22): T1 done (e9f408d): 48 pgTAP assertions green (`supabase test db`). T2 done (7d36bc0, 35cb03a): 33 vitest tests green, typecheck/lint clean. Slice boundaries: e9f408d = data layer; 7d36bc0+35cb03a = feature core (domains, ports, Supabase store, web-push adapter, `server-notifications` glue). VAPID env vars documented later in docs/operations/notifications.md; `.env.example` is blocked by the harness safety policy and must be edited by the user. Branch base note: feat/push-notifications branches off fix/dashboard-pre-start (8e24e11), so authored line counts since origin/main include that earlier fix.
- L6 (2026-12-22): T3 and T4 handed to parallel writers on disjoint surfaces (T3: service worker, inbox UI, permission, sign-out; T4: payment/enrollment/review triggers).
- L7 (2026-12-22): T3, T4, T5 and T6 done by writers on disjoint surfaces and fixed inline. Added kinds `student.test`, `staff.test` and `student.enrollment_granted` (the manual grant no longer reads "Pago confirmado"). Build blockers fixed after the slice commits: reading the unread count and the inbox in the shell must sit inside the page/layout Suspense boundary with `connection()` before cookies (the layout and `/app/avisos` blocked prerendering everywhere). Checks at close: vitest 187 files / 1731 tests, pgTAP 51 files / 1091 tests, typecheck and eslint clean, `pnpm build` exit 0 (sw.js carries push + notificationclick), Playwright notifications 3/3 plus student-nav, today and coach-panel specs green. Slice boundaries (commits): e9f408d T1 data layer; 7d36bc0 + 35cb03a T2 core; c90174d T3 + T6 client and admin UI; a32f65d T4 triggers; 4e5d017 T5 cron and ops doc. Pending for the user: add VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT to Coolify and `.env.example` (the harness blocks that file), schedule `/api/cron/notifications` every minute in Coolify, and decide F3 (T7/T8) and F4 (T9).
- L8 (2026-12-22): native review per work unit (user choice: "Revisar por commit (5 cadenas)") after the branch candidate stopped at preflight with `lens_context_budget_exceeded` (no authority created). Worktrees per slice under /tmp (removed after): T1 `review-d1c979326fb2955d` found CRITICAL R3-001 (a shared device that changed account could receive the previous owner's queued notice); fixed by requiring the device's owner to equal the recipient in `claim_notification_deliveries`, dropping other-account pending deliveries on registration, serializing registration per user and skipping disabled devices (commit 39d04b4, pgTAP 51). T2 `review-f8909f081b10c85f` found CRITICAL R3-001 (pain zones printed in the lock-screen body of `staff.pain_reported`); fixed: body is now the name plus "revisa la alerta en el panel", and the daily cap is counted before inserting (commit c839de4). T3+T6 `review-9d2bbfaaa3ff614a` found CRITICAL R3-001 (the card reported a device active from the browser subscription alone without confirming the server registration); fixed in the same commit. T4 `review-c11e43144f199c9a` approved with no corrections. T5 assessed medium risk, `reviewDue: false` (tier routed it, no review started). All approved lineages were acknowledged and their authority burned. Non-blocking advisories recorded for later (T1: R3-002 duplicate push if a worker dies after sending, R3-003 disabled device not claimed — fixed, R3-004 pruning not serialized — fixed; T2: R1-cap-count-semantics, R1-payload-health-data, R3-002 cap off-by-one — fixed, R4-001 recording errors only logged, R4-002 sequential dispatch vs lease, R4-003 no per-delivery store error isolation; T3: R3-002 nav Suspense has no fallback, R3-003/R4-002 sign-out ignores RPC error field, R3-004/R4-003 inbox unread count capped at 50 rows, R3-005 quiet card shown on Today too, R3-006/R4-004 read actions ignore RPC errors; T4: R1-001 `.select("id").single()` after the enrollment insert, R1-002 buyer email in the staff payload, R3-001 guest transfer awaits the notice before replying). Final checks with corrections: vitest 187 files / 1732 tests, pgTAP 51 / 1094, typecheck clean, eslint 0 errors (2 pre-existing warnings), `pnpm build` exit 0.
