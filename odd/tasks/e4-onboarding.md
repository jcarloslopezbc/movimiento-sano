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
- T2 (S1-S3): feature `src/features/onboarding` (domain parser, use case, Supabase repository, server action, form), legal draft texts and public privacy page, `/app/onboarding` page, `requireOnboarded()` gate on `/app` pages, README, unit + e2e tests. Route: inline. Status: pending.

Route evidence: one behavior chain (T2 depends on T1's table); no parallel units, no writer trigger.

## Log

- L1 (2026-12-04, user): "haz merge del PR y arranquemos E4"
- L2 (2026-12-04, user): onboarding timing: "después de su primera compra" (offered: before buying vs after first purchase).
- L3 (2026-12-04, user): legal texts: "pon un borrador estandar".
- L4 (2026-12-04, user): questionnaire: "déjalo así" (table in S2; the postpartum options were the assistant's proposal).
- L5: map (explorer): no onboarding code yet; gate per page like `requireStaff()` (`src/features/profiles/ui/require-staff.ts`) since there is no `/app` layout and layouts do not rerun on navigation; the proxy stays DB-free; hand-rolled validation parsers like `coach-admin/ui/payment-validation.ts`; no radio/checkbox primitives yet; pgTAP in `supabase/tests`.
