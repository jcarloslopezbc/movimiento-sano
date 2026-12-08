Objective: E14 bring the coach's Wix program experience into the app: home/gym switch per day, program welcome with equipment, post-session diary, weekly habits, and basic concepts help.
Branch: `feat/e14-wix-parity` (from `main` 49bf428). Delivery: ask-on-risk. Runner: vitest, pgTAP (`supabase test db`), Playwright (local Supabase env).

## Specs

Source material (L1): Wix program screenshots (4 weeks x 5 days, one follow-along video per day, intro step with video, gym PDF download and affiliate equipment links), the 8-week gym PDF and the monthly "bitácora" PDF.

- S1 Home/gym per day (option A, accepted as "la A"): "cada día muestra el video y, si existe, la versión con máquinas, y ella cambia entre las dos ahí mismo." The follow-along video serves home and the gym's functional area; the machines version is the structured gym routine. Replaces the single-routine pick by onboarding environment for the student's day view. Assumption: the onboarding environment only sets which version opens first.
- S2 Program welcome: an introduction video and a "lo que necesitas" equipment section with product links (e.g. "Aro de pilates", "Ligas de resistencia" with Amazon/MercadoLibre links). Assumption: configured per program by staff in the admin.
- S3 Post-session diary: when finishing a session the student records "¿Cómo me sentí?", "¿En qué tengo que mejorar?" and the session RPE (bitácora columns "En lo que tengo que mejorar", "Cómo me senti", "RPE"). Staff can read them.
- S4 Weekly habits: a daily check Monday to Sunday for the bitácora habits "Moverme", "Tomar dos litros de agua.", "Verduras en cada comida", "Horario para dormir", "Tomar el sol". Assumption: the habit list is configurable by staff, seeded with these five.
- S5 Basic concepts: in-app help explaining RIR, RPE and tempo (PDF "CONCEPTOS BÁSICOS"), reachable from where the prescription shows them.

Non-goals: PDF downloads (E2 L65, "sí, quedan fuera"); dated monthly cohorts; technique video review (see L3).

## Tasks

- [x] T1 S1 home/gym switch in the day view — route: inline, commit d85f0a7, review: medium/under_budget (pending boundary origin/main) (RED: 14 read-today tests failing on missing `routinesForBlock`; GREEN: vitest 963, eslint, Playwright today.spec 3/3)
- [x] T1b S1 progress, coach adherence and check-ins count the days of every version — route: inline (RED: prescribedDaysAcross missing, progress union 8≠12, check-in routinesForBlock missing; GREEN: vitest 966, eslint, build, Playwright today/check-ins/progress/coach-panel/workout-log/progression 18/18; coach-panel inbox test failed once in parallel, passed 4/4 alone)
- [x] T2 S3 post-session diary — route: inline (RED: pgTAP session-diary 9/9 failing on missing columns, vitest session-diary/save-diary missing modules + read-today diary; GREEN: pgTAP 505 PASS, vitest 973, eslint, build, Playwright workout-log/today 8/8, coach-panel 5/5)
- [ ] T3 S4 weekly habits (staff list + student checks) — route: inline
- [ ] T4 S2 program welcome and equipment links — route: inline
- [ ] T5 S5 basic concepts help — route: inline

## Log

- L1 (2026-12-08, user): "Antes de continuar quiero hacer el siguiente planteamiento para ver si esta cubierto en la aplicacion: Anteriormente Laura utilizaba la plataforma de wix planes de prgrama para vender su entrenamiento online en casa y en gimnasio, te voy a compartir capaturas de pantalla de como esta organizado. Como puedes ver en la plataforma esta configurarda para 4 semanas y se indica que toca cada dia, dentro de cada dia esta el video que se puede seguir uno a uno para hacer el ejercicio en casa normalmente con equipo basico, pero tambien se puede seguir ese mismo vide en gimnasio en las areas funcionales que ahi se tienen es decir sin maquina, adicional Laura incluye un pdf para poder seguir gimnasio pero con maquinas. Tambien vas a encontrar una bitacora en pdf para llevar un tipo de resintro. Ambos pdf tambien te los comparto. La idea de esta app es hacer algo similar, pero llevar un mejor control y crear una buena experiencia de usuario hacia las usuarias. Analiza toda la info que te comparto para ver que vale la pena cambiar, integrar, configurar, etc."
- L2 (2026-12-08): gap analysis. Covered: 4-week blocks x days 1-5, day video (video-only days allowed), structured gym routine (sets, rest, tempo, RPE/RIR, goal_tag strength/hypertrophy, notes, alternative), per-set logging, block RPE ranges, WhatsApp support. Gaps: student cannot switch home/gym (routine picked once by onboarding environment; no home routines seeded), no intro/equipment links, no session notes or session RPE, no habit tracking, no concepts help.
- L3 (2026-12-08, user): "la A, y agrega los cuatro puntos a integrar. Adicional como vez una opcion de solicitar revision de mis ejercicios y que esto sea un costo adicional fijo por evento, como vez esta funcionalida?" Technique review per paid event: opinion given; scope decision pending (separate epic recommended).
- L4 (2026-12-08, user): "E15 separada, arranca con E14". Technique review per paid event goes to its own epic E15 after E14. T1 starts.
- L5 (2026-12-08): T1 done. `readToday` loads every routine of her level for the block (one per environment), lists the days of all versions, counts a day completed in either version, and opens the requested version (`?modo=casa|maquinas`), else her onboarding environment, else the only version with the day. Behavior change by design: a gym student whose block only has the home routine now gets it instead of "Tu rutina se está preparando" (the video serves the gym's functional area). Check-ins keep `routineForBlock` unchanged.
- L6 (2026-12-08): T1 differential: Progress, the coach dashboard adherence and the weekly check-in still used the single routine of her onboarding environment, so a day of the other version (or a gym student on a video-only block) was not prescribed. T1b: they now take every routine of her level per block and count each day index once (`prescribedDaysAcross`); `routineForBlock` removed (no callers left).
- L7 (2026-12-08): T2 done. `workout_sessions.feeling`, `to_improve`, `session_rpe` (migration 20261208150000_session_diary.sql, grant update to authenticated; staff have no update policy so they only read). Finishing a session now keeps her on the finished day (`/app?dia=N&modo=…`) where the diary form shows; the next day is still marked "hoy". Behavior change: before, finishing showed the next day. The diary is found by day index, so it shows in either version. Staff read the latest 50 at `/admin/diario` (nav "Diario").
