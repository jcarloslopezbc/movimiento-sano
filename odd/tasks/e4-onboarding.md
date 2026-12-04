Objective: E4 Onboarding (spec §11: "Questionnaire, health disclaimer, privacy consent"): after her first purchase a student answers the questionnaire and accepts the health disclaimer and the privacy notice before using the student app.
Branch: `feat/e4-onboarding` (from `main` 4a0219a). Delivery: ask-on-risk. Runner: vitest (`pnpm test`), pgTAP (`supabase test db`), Playwright (`pnpm test:e2e`).

## Specs

- S1: When: "después de su primera compra". A signed-in student with at least one enrollment (any status) and no onboarding answers is sent to the onboarding screen from every `/app` page except the purchase flow (`/app/compra/**`) and the onboarding screen itself. Without an enrollment nothing changes. Staff are not affected.
- S2: Questionnaire, accepted by the user as proposed ("déjalo así"):

  | Pregunta | Opciones |
  |---|---|
  | Objetivo | Fuerza · Ganar músculo · Perder grasa · Recomposición |
  | Dónde entrenas | Gym · Casa |
  | Nivel | Básico · Intermedio · Avanzado |
  | Posparto | No · Sí, menos de 6 meses · Sí, más de 6 meses |
  | Molestias o condiciones (varias, opcional) | Las 9 de la biblioteca: Dolor de espalda, Dolor lumbar, Fascitis plantar, Hipercifosis, Mano y muñeca, Rodilla, SX piramidal, Tobillo, Valgo de rodilla |

  "Al final van dos casillas obligatorias: aceptar el deslinde de salud y aceptar el aviso de privacidad." Goal, environment, level and postpartum are required; conditions are optional. Missing answers show a Spanish error per field and keep the other answers.
- S3: Legal texts: "pon un borrador estandar". A standard draft of the health disclaimer and of the privacy notice (LFPDPPP, health data as sensitive data, spec §10), each visibly marked as pending legal review. The privacy notice is readable on a public page linked from the onboarding screen.
- S4: Storage (spec §4.2 `onboarding_answers`): one row per student with her answers, `health_disclaimer_accepted_at` and `privacy_accepted_at`. Only she can create it and read hers; staff can read all (coach needs level and conditions for later epics). Values outside the lists of S2 are refused by the database.
- Assumptions (not asked): "first purchase" = any enrollment row, so a pending transfer reaches onboarding once staff mark it "Recibido"; the accepted legal texts' version is stored with the row (`legal_version`) so a later legal revision can tell who accepted which draft; answers are not editable by the student in E4 (no request); the iOS install guide (spec §10) and data export/deletion are out of E4.

## Tasks

- T1 (S4): migration `onboarding_answers` (enums, checks, RLS, grants) + pgTAP. Route: inline. Risk: item 2 (RLS on sensitive health data). Status: done (RED: plan 15 ran 1, table missing; GREEN: onboarding 15/15, pgTAP suite 13 files 327 pass).
- T2 (S1-S3): feature `src/features/onboarding` (domain parser, use case, Supabase repository, server action, form), legal draft texts and public privacy page, `/app/onboarding` page, `requireOnboarded()` gate on `/app` pages, README, unit + e2e tests. Route: inline. Risk: none (the onboarding gate is not access control; `e2e/support.ts` `runSqlForEmail` now also returns psql output, callers unchanged). Status: done (RED: domain and use case tests failed on missing modules; GREEN: vitest 45 files 522, typecheck and lint clean, build ok, e2e 57 passed + onboarding 3 after a locator fix; e2e written after the code, no e2e RED).

Route evidence: one behavior chain (T2 depends on T1's table); no parallel units, no writer trigger.

## Log

- L1 (2026-12-04, user): "haz merge del PR y arranquemos E4"
- L2 (2026-12-04, user): onboarding timing: "después de su primera compra" (offered: before buying vs after first purchase).
- L3 (2026-12-04, user): legal texts: "pon un borrador estandar".
- L4 (2026-12-04, user): questionnaire: "déjalo así" (table in S2; the postpartum options were the assistant's proposal).
- L5: map (explorer): no onboarding code yet; gate per page like `requireStaff()` (`src/features/profiles/ui/require-staff.ts`) since there is no `/app` layout and layouts do not rerun on navigation; the proxy stays DB-free; hand-rolled validation parsers like `coach-admin/ui/payment-validation.ts`; no radio/checkbox primitives yet; pgTAP in `supabase/tests`.
- L6: T1 independent verifier (item 2): all S4 points PASS with rolled-back probes (other student's row via select, insert, upsert, update, delete refused; acceptance stamps and created_at not writable; anon refused; staff read all; out-of-list values refused); `supabase test db` 13 files 327 pass.
- L7: T2 notes: the gate reads `profiles` through `profiles/infrastructure` and `enrollments` directly, like `coach-admin` already does (the features rule asks for application exports; no such export exists yet). Legal drafts have bracketed fields for the client (responsible party, address, contact email). Next: user review of the drafts; publish on request.
- L8 (2026-12-04, user consent "Review this change"): native review of 4a0219a..03b70f1 (assess high, item 2 escalated; lenses risk, reliability; lineage review-fca4c7d676f024a3): approved, acknowledged, authority burned. Risk lens: no findings. Advisory follow-ups (non-blocking): R3-001 the save path does not check that the onboarding is due (a student without an enrollment could post the action and answer early; she still gives every answer and both acceptances); R3-002 the gate is opt-in per page, future `/app` pages must call `requireOnboarded()`; R3-003 no repository test for the answers-read error and the `hasAnswers` mapping.
- L9 (2026-12-04, user): "sí, pushea la rama y abre el PR"; chain strategy: "Feature Branch Chain (Recommended)". Tracker #34 (`feat/e4-onboarding`, draft, empty opening commit 01aba92) → #35 `-01-db` (3010f34, 157 lines) → #36 `-02-screens` (c424d91 + this log, ~1043 lines, `size:exception`). Slices rebased onto the tracker commit (same content as the reviewed f404233/03b70f1). Merge order: #35 into the tracker, #36 retargeted and merged, then #34 into `main` after the legal fields are filled or accepted as drafts.
- L10 (2026-12-04, user: "haz los merges cuando pase el CI"): #35 and #36 merged into the tracker (#36 retargeted first), #34 merged into `main` as 47b553b after its checks passed. Publish run 47398566515: GHCR build, staging migrations, Coolify deploy, all success. Staging: `/api/health` 200, `/aviso-de-privacidad` 200. Pending: the client fills the bracketed legal fields (and bumps `LEGAL_VERSION`); manual check on staging (a student with a purchase lands on the onboarding); follow-ups R3-001..R3-003 (L8). Next: E5 Workout session.
