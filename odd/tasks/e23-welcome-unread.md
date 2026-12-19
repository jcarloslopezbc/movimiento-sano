# E23 Welcome unread

Objective: Today highlights the program welcome until she opens it (and again when Laura updates it); afterwards it is a discreet link under the program name.
Branch: feat/welcome-unread. Delivery: single PR. Runners: vitest, pgTAP (`supabase test db`), Playwright.

## Specs

- S1 Unread: while she has not opened the welcome, Today shows the card at the top with a "Nuevo" badge and a softly pulsing dot (no glow; no animation with reduced motion).
- S2 Seen: once she opens `/app/bienvenida`, the card leaves Today; the welcome stays one tap away as a discreet "Bienvenida" link next to the program name ("Mujer Fuerte · Bienvenida · Mis programas").
- S3 Stored on the server per student and program (not on the phone), so it does not come back on another device or after signing out.
- S4 Updated: if Laura edits the welcome (text, video or "lo que necesitas") after she opened it, the card comes back with an "Actualizado" badge until she opens it again.
- S5 Approach accepted by the user (L1): not shown every day 1 of the week; shown only when unread or updated.

## Tasks

- [x] T1 S1-S5 Migration (`programs.welcome_updated_at` kept by triggers, `program_welcome_reads` with RLS), domain status, mark-as-seen on opening, Today card and header link, pgTAP + unit + e2e, docs. Route: inline. Risk: item 2 (new RLS policies on a student-written table).

## Log

- L1 (2026-12-18): user: "La pantalla de hoy actualmente muestra siempre el bloque de bienvenida y lo que necesitas, eso esta super para quel principio del programa la alumna pueda ver el mensaje de laura y lo que estara ocupando el resto del programa, seria bueno solo mostrarlo en el dia 1 de cada semana y al principio que suelte un tipo de resplandor o algo como notificacion de que no ha sido abierto para que sea lo primero que abra la alumna, una vez que lo lea quiza quitarlo o poner la opcion de consultarlo en un lugar mas discreto quiza una opcion abajo del nombre del programa o asi, antes de hacer algun cambio, que propones tu de acuerdo a la  mejor experiencia del usuario y ux/ui". Proposal (highlighted until opened with a "Nuevo" badge, discreet link afterwards, back only with "Actualizado" when Laura edits it; not every week) accepted: "sí, implementa ese enfoque".
- L2 (2026-12-18): T1 done. RED: pgTAP (table missing), `welcomeStatus` and `readWelcome`/`markWelcomeSeen` unit tests failed first. GREEN: pgTAP 38 files 818 pass (program-welcome-reads 18), vitest 1356, tsc/eslint clean (2 pre-existing warnings in `workout-session/domain/today.ts`), e2e welcome 3/3 (x2), today/workout-log/pwa/student-nav/next-week pass; 4 `cms.spec.ts` catalog/library tests fail locally on `main` too (accumulated local data), not touched here. Screenshots: card with "Nuevo" at the top; after opening, only "Mujer Fuerte · Bienvenida · Mis programas". Independent verifier (item 2): no blockers, S1-S5 met (UI by reading; e2e covers it); its RLS probes (move read to another program/student, expired enrollment) added to pgTAP. Notes kept: the header link is shown also while unread; an edit landing between page load and the mark is marked seen (tiny window); an equipment update with no change still stamps the welcome.
- L3 (2026-12-18): PR #129 merged after green CI (4d457f3); staging deploy applied `20261218120000_program_welcome_reads.sql` and passed the health check. User: "ya lo probé en staging y se ve bien". Feature closed.
