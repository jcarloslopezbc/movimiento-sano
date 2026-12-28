# Program syllabus (temario completo del programa)

Objective: show the whole program as a syllabus (all blocks numbered with their weeks, like a course
outline) on Mis programas and Programas disponibles, marking where she is and what is available,
locked or not published yet, without hiding what comes. Gives the student visibility of the program
she bought or may buy.
Branch: feat/program-syllabus. Delivery: single PR. Runners: vitest, Playwright.

## Specs

- S1 Where (L2: "Ambos"): every card of "Mis programas" keeps its title, status line, "Continuar" and
  "Comprar el siguiente bloque"; it gains a collapsible "Ver programa completo" (native
  `<details>`, no client JS) and a link "Abrir programa" to `/app/programas/[id]`.
- S2 Syllabus detail (L2: "Bloques + semanas con estado"): all blocks of the program numbered with
  their titles; each block lists its week chips 1..weeks_per_block; the current block is open by
  default, the rest collapsed. The week theme (`weeks.focus_md`) is shown only when the week is
  readable (published and unlocked); nothing of locked or unpublished content is ever rendered.
- S3 States (L2: "En curso · Disponible · Próximamente · Bloqueado"): "En curso" on her current
  block and week; "Disponible" on a block she has unlocked whose week is published; "Próximamente"
  on a purchased block she has not reached yet or a week not published; "Bloqueado" on a block she
  has not bought. No per-block buy buttons, no "En tu compra" label.
- S4 Program page `/app/programas/[id]`: program title, her status/position and the same
  Continuar / Comprar el siguiente bloque actions when they apply, the full syllabus already
  expanded, and a way back to Programas. For a program she has not bought: the storefront preview
  (blocks and weeks, all "Bloqueado"/"Próximamente") and the buy call to action when it is on sale.
  A bad or unpublished id answers not found.
- S5 Programas disponibles (L2: "Sí, misma vista para los no comprados"): the same syllabus,
  collapsed with "Ver programa completo", built from the storefront preview already loaded.
- S6 Data: no new migration. Enrolled: `program_outline(program)`, `program_unpublished_weeks(program)`,
  `weeks` (RLS decides which themes she may read), the program's `weeks_per_block` and her position.
  Not enrolled: the `preview` of the storefront read. Pre-sale enrollment (not started, outline
  empty): fall back to the preview and say "Tu programa empieza el …".

## Tasks

- [x] T1 S2,S3,S6 Domain and data: pure `buildSyllabus` (blocks, week states, current block/week,
  week themes only when readable, preview fallback for not enrolled/pre-sale) with tests; session
  reads for the enrolled syllabus (outline + unpublished weeks + readable themes + weeks_per_block).
  Route: worker. Risk: item 2 (must never render locked or unpublished content).
- [x] T2 S1,S4,S5 UI: Syllabus component (native details accordion, state chips with accessible
  labels and the existing tokens), "Ver programa completo" + "Abrir programa" in the Mis programas
  card, the `/app/programas/[id]` page (Suspense + connection + requireOnboarded + notFound), the
  syllabus in Programas disponibles, e2e. Route: worker. Risk: item 3 (new route under /app).

## Log

- L1 (2026-12-23): user: "Quiero hacer unos cambios, en esta parte de los programas y mis programas, quiero que se pueda ver el desgloce el programa completo, en este caso el usuario que se muestra ya esta inscrito en el programa de sistema de fuerza progresiva, solo se muestra en el bloque y semana en la que va y la opcion de cotinuar, eso esta bien, pero quisiera que hubioera una vista general de todo el programa, el numero de bloques que tiene y las semnas como normalmente se ve un curso y su temario por ejemplo, eso si, marcac cualess estan disponible y en cual va, en este caso para este usurio solo se muestra el bloque uno disponible pues los demas no estan aun, pero si se visualizan. Me entendiste? antes de implementarlo dime si tienes alguna duda o realizame las preguntas necesarias para hacerlo de la mejor manera y con una buena experiencia de usuario, lo que queremos es darle visibilidad al usuario."
- L2 (2026-12-23): answers to the design questions: "Ambos" (accordion + program page); "Bloques + semanas con estado"; "En curso · Disponible · Próximamente · Bloqueado"; "Sí, misma vista para los no comprados". Decisions kept from the proposal: week theme only when published/unlocked, current block open by default, no per-block buy buttons, native `<details>` accordion.
- L3 (2026-12-23): T1+T2 done by a writer, fixed inline after e2e: no duplicated breakdown in Programas disponibles (the card keeps its LockedPreview with days; the unified syllabus lives on the program page reached from "Abrir programa"), native details DOM assertions scoped (hidden route kept by React Activity, nested details). Checks: vitest 1892 (enrollment 238), typecheck, eslint, build 61/61, Playwright 11/11 (program-syllabus 3, programs-tab, membership-programs, student-nav).
