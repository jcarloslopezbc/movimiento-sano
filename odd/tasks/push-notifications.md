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

- [ ] T1 S1,S2,S4 Migration (`push_subscriptions`, `notifications`, `notification_deliveries`, RLS, RPCs) and pgTAP. Route: inline. Risk: item 2 (new RLS policies, push endpoints are capability secrets).
- [ ] T2 S1,S2,S4,S5 Notifications feature core: `Notifier` port, kind catalog and templates, Supabase repositories, web-push adapter (VAPID), dedup and quiet hours. Route: inline. Risk: item 5 (new dependency `web-push`, VAPID secrets).
- [ ] T3 S1,S4,S5 Service worker `push`/`notificationclick`, permission activation UI + test notice, `/app/avisos` inbox with badge, subscription delete on sign-out. Route: inline. Risk: item 5 (service worker change ships to every installed PWA).
- [ ] T4 S2,S5 Staff triggers: sale/enrollment (Stripe webhook, confirmed transfer, manual enrollment, membership), pending transfer validation (in-app and guest), technique review to answer, reported pain; student payment confirmed/rejected. Route: inline. Risk: item 1/6 (touches the payment webhook path; a failure must never roll back a recorded payment).
- [ ] T5 S2,S5 `/api/cron/notifications` (dispatch, retries, dead-subscription pruning, daily pending-transfer reminder) and `docs/operations/notifications.md`. Route: inline. Risk: item 5 (new Coolify scheduled tasks).
- [ ] T6 S2 Staff bell + inbox in `/admin`, close checks (pgTAP, vitest, e2e, typecheck, lint, build). Route: inline. Risk: none.
- [ ] T7 S1 F3 student calendar rules (check-in, advance week, published week, program start, new welcome, finished block, review upload/answer, membership). Pending: waits for user approval of F3.
- [ ] T8 S4 Membership payment failure notice in the Stripe webhook (`invoice.payment_failed`). Pending: waits for F3 and the Stripe event being enabled.
- [ ] T9 S3 F4 dashboard messages composer (audience, preview, schedule, history, caps). Pending: waits for user approval of F4.

## Log

- L1 (2026-12-21): user: "Hay que continuar con las notificaciones push de la pwa, antes de implementar algo, el objetivo principal de las notificaciones quiero que sea para indicarle a la alumna que tiene que hacer alguna accion en la app od entro de su programa, enviar tambien un mnesaje informativo desde el dashboard, tambien que el admin o personals del staff puedan recibis notificaciones de una venta o inscripcion y cuando se necesita validar un pago por transferencia, con esta idea y algunas mas que tu considweras necesarias y de valor, arma un plan o una propuesta antes de implementar algo"
- L2 (2026-12-21): proposal delivered (catalog of 17 notices, architecture, phases F1-F5, risk, non-goals). Accepted extras: inbox as source of truth; push as bell; catalog includes payment confirmed/rejected for the student, technique review to answer and reported pain for staff, published week, welcome update, finished block, membership; privacy (no health data in payload); quiet hours 21:00-08:00 CDMX for students; max 2/day; dedup keys; VAPID read server-side per request; `after()`/cron dispatch so payments never depend on push; sign-out wipes subscriptions; test-notice button; docs + pgTAP + e2e.
- L3 (2026-12-22): user answers on the plan: "F1 + F2 (base + staff)"; "No por ahora: bandeja + push"; "Inmediatos 24/7".
- L4 (2026-12-22): user approved starting F1 + F2: "Sí, arrancá con F1 + F2".
