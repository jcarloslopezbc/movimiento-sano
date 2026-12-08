Objective: E13 the student account screen after the Stitch design "Cuenta y Seguridad" (project 1085255458592620888, screen node_10354291477986980930), with the support contact configurable by staff in the admin.
Branch: `feat/account-screen` (from `main` 1b5966e). Delivery: ask-on-risk. Runner: vitest, pgTAP (`supabase test db`), Playwright (local Supabase env).

## Specs

User requests: L1 "implementa la pantalla de cuenta t seguridad como esta en stitch"; L3 "deja fuera solicitar exportacion y eliminacion de cuenta. el numero de whatsapp y correo de soporte debe ser configurable desde el dashboar, en numero solo es esclusivamnete oara vontacto de whatsapp por lo ie se debera generar el enlace wa.me con el numero configurdo por el admin".

Design texts are quoted verbatim from the Stitch screen.
- S1 Header: eyebrow "Tu espacio personal", h1 "Cuenta y Seguridad" (left aligned, as in the design). Bottom nav unchanged (Cuenta active).
- S2 Profile card: avatar with initials, h2 = display name (fallback: the email), the email, button "Editar"; read-only tiles "Zona horaria" (friendly label of `profiles.timezone`) and "Perfil activo" (from `onboarding_answers`: environment · level, e.g. "Gimnasio · Intermedio"; hidden when there are no answers).
- S2b "Editar perfil" dialog: "Nombre visible" (1-80, trimmed like the database) and "Zona horaria" select with the design's cities "Ciudad de México (GMT-6)", "Monterrey (GMT-6)", "Tijuana (GMT-8)", "Cancún (GMT-5)" stored as IANA names (`America/Mexico_City`, `America/Monterrey`, `America/Tijuana`, `America/Cancun`); a stored zone outside the list stays selectable as is. Close button aria-label "Cerrar edición"; primary "Guardar cambios". Saves through the student's own session (column grants `display_name`, `timezone` exist).
- S3 "Seguridad y contraseña": collapsible "Crear o cambiar contraseña" with the design's text "Si iniciaste sesión hace más de 24 horas, te pediremos un código de verificación de 6 dígitos en tu correo antes de guardar.", fields "Nueva contraseña" and "Confirmar contraseña", primary "Actualizar contraseña". Keeps the existing behavior: the verification-code field and "Enviar otro código" when asked, all messages, and that the password is optional (login by emailed code still works).
- S4 "Mis pagos e inscripciones": the student's own payments, newest first: program title (and offer title), method ("SPEI" for transfer, "Tarjeta" for card), date, "Ref. <reference>" for transfers, amount in MXN, a status badge (paid with an active enrollment → "Activa"; other payment and enrollment states get plain labels). Empty state when there are none. "Comprar un programa" stays on this screen (the design dropped it, but without it she cannot buy the next block).
- S5 "Ayuda y soporte": the design's text "¿Tienes dudas con tu acceso, un pago o algún video? Escríbenos de lunes a viernes de 9:00 a 18:00 h (CDMX)." and buttons "WhatsApp" (link `https://wa.me/<digits>` from the admin-configured number; the number is used only for WhatsApp) and "Correo" (`mailto:` the configured email). A button is hidden when its value is not configured; the card is hidden when neither is.
- S6 "Privacidad y datos (LFPDPPP)": only the row "Aviso de Privacidad y Salud" → `/aviso-de-privacidad`. Out of scope (L3): "Solicitar exportación de mis datos", "Solicitar eliminación de cuenta y datos".
- S7 Sign-out: "Cerrar sesión en todos los dispositivos" (secondary, full width). Same behavior as today: global sign-out, refused offline, flushes then wipes this phone's queue.
- S8 Admin (L3): staff configure the support WhatsApp number and email in the admin (new page `/admin/soporte`, nav "Soporte"). The number accepts "+52 1 55 1234-5678" style input and is stored as digits only (8-15); blank clears it. Email validated; blank clears it. Shows the resulting wa.me link.
- Shared contract (parent, written first): `support_settings` single row (`whatsapp_number` digits, `email`), RLS read by signed-in users, update by staff (migration `20261208120000_support_settings.sql`, pgTAP `support-settings.test.sql`); `src/features/support/domain/support-contact.ts` (`parseWhatsappNumber`, `whatsappLink`, `parseSupportEmail`, `SupportContact`); `src/features/support/ui/support-data.ts` (`loadSupportContact()`).
- Assumptions (not asked): the hours text stays as in the design (not configurable); design placeholder data (names, "$5,990", "Guía Anual · 12 Bloques") is replaced by real data.
- Standing UI rules: Tailwind + `@/shared/ui/primitives`, thin routes, components in `src/features/<feature>/ui/`, light theme, WCAG 2.2 AA (44 px), es-MX copy; code/tests in English. Help text and docs updated.

## Tasks

- [x] T0 (contract): support domain + migration + pgTAP + `loadSupportContact`. Route: inline (parent). RED/GREEN: vitest 7, pgTAP PASS.
- [x] T1 (S8): admin `/admin/soporte` page, nav item, save action (staff only) through the support domain parsers, unit + e2e. Route: delegated writer (parallel unit A).
- [x] T2 (S1-S7): account screen rebuild: profile reader/writer, payments history reader, password accordion, support card (uses `loadSupportContact` + `whatsappLink`), privacy row, sign-out label; unit + e2e; existing e2e adjusted. Route: delegated writer (parallel unit B).
- [x] T3: seam check (full vitest, pgTAP, build, e2e), docs (spec), independent verifier (items 1/2: new table + RLS, profile writes).

Route evidence: T1 and T2 are independent units with disjoint edit surfaces, each several minutes of work, launched together; the parent session is past the long-session backstop.

## Log

- L1 (2026-12-07, user): "implementa la pantalla de cuenta t seguridad como esta en stitch".
- L2 (2026-12-07): explorer mapped the design (texts above) and classified each element; parent asked for support contact data and the export/deletion handling.
- L3 (2026-12-07, user): "deja fuera solicitar exportacion y eliminacion de cuenta. el numero de whatsapp y correo de soporte debe ser configurable desde el dashboar, en numero solo es esclusivamnete oara vontacto de whatsapp por lo ie se debera generar el enlace wa.me con el numero configurdo por el admin".
- L4 (2026-12-07): T0 done inline (RED: module missing; GREEN: vitest 7, pgTAP PASS incl. student cannot update, anon cannot read). T1 and T2 launched in parallel.
- L5 (2026-12-07): T1 done (writer A) a54eaac: /admin/soporte, nav "Soporte", save use case through the support parsers; RED (module missing) then GREEN, vitest 72. T2 done (writer B) ceaa704: account screen in src/features/account (profile, edit dialog, password accordion, payments history, support card, privacy row, sign-out label); RED (5 test files, modules missing) then GREEN, vitest 206. Parent: both specs wrote the shared support_settings row under fullyParallel → moved the support-card e2e into e2e/support-settings.spec.ts with serial mode. Seam check: vitest 958, pgTAP PASS, build OK, Playwright 98/98. Payments reader note: program/offer titles fall back to "Programa" when RLS hides them (no active enrollment / inactive offer).
- L6 (2026-12-07): independent verifier: S1-S8 PASS, no blockers (RLS and grants, requireStaff in page and action, own-row profile writes limited to display_name/timezone, payments filtered to her rows, card session ids never sent to the client, wa.me re-validated). Fixed its advisory with RED first: the support email refuses "?", "&", ",", "%", "#", "/" (mailto: parameter injection) in the parser and the migration check (regex checked on local Postgres: same results). Kept: a paid payment whose enrollment RLS hides shows "Pagado".

