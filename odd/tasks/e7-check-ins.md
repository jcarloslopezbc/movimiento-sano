Objective: E7 Check-ins & alerts (spec §11: "Weekly/monthly close-out, cron alerts, coach inbox, email digest"; §5.6; tables `check_ins`, `alerts` at §217-218) with the client's Stitch screens "Check-in Semanal" and "Panel Coach — Dashboard y Bandeja de Alertas".
Branch: `feat/e7-check-ins` (from `main` 2e45dce). Delivery: ask-on-risk. Runner: vitest, pgTAP (`supabase test db`), Playwright (`npm run build` then `npx playwright test`).

## Specs

User-approved package (verbatim, L3):
- S1 Alerts: "Alertas: una función SQL generate_alerts() corre a diario con pg_cron a las 07:00 de CDMX; además, un check-in con dolor crea su alerta al guardarse. Una alerta abierta por alumna y tipo; inactive se resuelve sola cuando vuelve a entrenar."
- S2 Thresholds: "Umbrales editables por el staff en el admin (tabla alert_settings): fatiga ≥ 8 en 2 check-ins semanales seguidos; inactividad de 10 días sin sesión completada (o desde el inicio); solo inscripciones activas."
- S3 Check-in: "Check-in: la pantalla Hoy lo pide al completar la semana o al terminar la semana sin él; uno por inscripción, tipo, bloque y semana, editable esa semana. Fatiga, progreso y dolor obligatorios; zonas obligatorias si hubo dolor. El cierre mensual es el mismo formulario al final de la semana 4. Las zonas de Stitch (Lumbar, Rodilla, Cadera, Suelo pélvico, Hombro, Tobillo, Cuello, Muñeca) se usan también como zonas de la biblioteca, y el video sugerido es el primero que coincide."
- S4 Alert record: "La alerta guarda check-in, fechas, quién la revisó o resolvió y la nota."
- S5 Coach panel: "Panel coach en /admin según Stitch: barra lateral con badge de alertas, KPIs (alumnas activas, adherencia promedio, alertas abiertas, transferencias por confirmar), bandeja con filtros, \"Marcar revisada\" y \"Resolver con nota\", y tabla de alumnas recientes. Fuera: Difusión, Asistente IA, lista y perfil de alumnas, y el delta semanal de WAU."
- S6 Digest: "Resumen diario por correo (Resend) a todo el staff, solo con alertas nuevas desde el anterior." Trigger (user choice "Sí, correo por Coolify (Recommended)"): route `/api/cron/alerts-digest` protected by `CRON_SECRET`, called by a Coolify scheduled task; setup documented.
- Standing UI rules for Stitch screens (user): Tailwind + `@/shared/ui/primitives`, thin routes, components in `src/features/<feature>/ui/`, strict light theme, WCAG 2.2 AA (44 px targets), es-MX.

## Tasks

- T1 (S1, S2, S4, S3 storage): migration `check_ins` (unique per enrollment, scope, block, week; student writes own, editable that week; staff read), `alerts` (+ check_in_id, created_at, acknowledged_at/by, resolved_at/by, note; one open per user and kind), `alert_settings` singleton (staff), `generate_alerts()` and the pain alert on save, pg_cron at 07:00 CDMX; pgTAP. Route: delegated (writer; trigger: long-session context backstop). Risk: item 1 (new persisted data, cron) and item 2 (RLS). Status: pending.
- T2 (S3): check-in screen after Stitch + Today prompt + suggested library video + e2e. Route: delegated (writer; context backstop). Risk: none expected. Status: pending.
- T3 (S5, S2 UI, S4 actions): coach panel `/admin` after Stitch (layout with sidebar and badge, KPIs, inbox with filters and actions, recent students), alert settings UI, e2e. Route: delegated (writer; context backstop). Risk: item 2 (staff-only actions). Status: pending.
- T4 (S6): digest route with `CRON_SECRET`, Resend mailer (pattern of `resend-transfer-mailer.ts`), "since the last digest" tracking, tests, Coolify setup doc. Route: delegated (writer; context backstop). Risk: item 2 (secret-protected endpoint) and item 5 (deploy config doc). Status: pending.

Route evidence: T2-T4 depend on T1's schema; T2 and T3 touch disjoint surfaces and could run in parallel after T1; writers are delegated because the parent session is past the long-session backstop.

## Log

- L1 (2026-12-04, user): "continua con las que faltan"; chose "E7 completo (Recommended)" for the Check-in and Panel coach screens.
- L2: map (explorer): Resend via fetch in `src/features/enrollment/infrastructure/resend-transfer-mailer.ts` (port `TransferMailer`, idempotency key, fake fetcher tests); no cron, pg_cron or pg_net today; CI starts Supabase without edge-runtime; singleton settings pattern `payment_settings` (`20261204130000_transfer_payments.sql:15-37`); `is_staff()`, `requireStaff()` (`src/features/profiles/ui/require-staff.ts`); no admin layout; last session of the week = `completedDays` covers the routine week's day indexes; E8 adherence reusable; Stitch check-in fatigue labels 1-10 and copy, coach panel sections and copy summarized; alerts table needs extra columns for S4.
- L3 (2026-12-04, user): approved the S1-S6 package with "Sí, correo por Coolify (Recommended)".
