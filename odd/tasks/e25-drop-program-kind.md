# E25 Drop the program kind

Objective: programs no longer carry a fixed kind (`annual_guide`, `core_sano`, `mujer_fuerte`); a program is told apart by its title and categories, so a new program (Laura's "Sistema de Fuerza Progresiva 2027") needs no migration.
Branch: feat/e25-drop-program-kind (stacked on feat/per-side-reps, PR #136); T1 in PR #137. Delivery: ask-on-risk, expand then contract (two deploys). Runners: pgTAP (`supabase test db`), vitest, Playwright.

## Specs

- S1 (user, L1): "Quitar el tipo" — the program kind is removed: the CMS program form has no "Tipo" field, the program list shows no kind, the assistant's program draft has no kind.
- S2 Expand: the app stops reading and writing `programs.kind`; the column stays (nullable) until the app that ignores it is deployed. Existing programs keep working unchanged.
- S3 Contract (after S2 is deployed to staging): `programs.kind` and the enum `program_kind` are dropped; tests, seeds and e2e fixtures stop inserting a kind.
- S4 Docs (technical spec data model) and seeds without kind.

## Tasks

- [x] T1 S1, S2, S4 Expand: migration `programs.kind` drop not null; domain, repository, CMS form and list, assistant draft tools, seeds, docs and their tests without kind. Route: inline (mechanical, one behavior). Risk: item 3 (assistant tool schema and seed JSON format lose a field). Commit 163411c.
- [ ] T2 S3 Contract: migration drops `programs.kind` and `program_kind`; pgTAP (29 files) and e2e (17 files) fixtures without kind. Route: inline after T1 is deployed. Risk: item 1 (drops a stored column).

## Log

- L1 (2026-12-19): user, after learning the kind only labels programs in the CMS list, chose "Quitar el tipo (Recomendado)" over adding "Fuerza progresiva" to the list or a free-text kind.
- L2 (2026-12-19): map: kind is read only in `src/app/admin/programas/page.tsx` (label), written by the program form, `parseProgramInput`, the repository, the assistant draft tool and the seeds; no SQL function or behavior depends on it. Forecast ~250 authored lines (T1 ~120, T2 ~130 mostly fixture lines).
- L3 (2026-12-19): T1 inline. RED: 40 vitest failing while the kind was still required (domain, assistant create/edit program, seeds); pgTAP "a program needs no kind" fails with the not-null constraint (checked in a rolled-back transaction), passes after `20261219170000_program_kind_optional.sql`. GREEN: vitest 1392, pgTAP 874, tsc and `next build` clean, eslint 0 errors. The CMS options test now keeps "Semanas por bloque" instead of "Tipo"; the program form test asserts there is no "Tipo". e2e CMS + assistant 18/18; full e2e (3 workers) 142 pass, 1 fail `coach-panel.spec.ts:106`, which fails the same way on the base build (local environment, see feat/per-side-reps). Also removed: the kind from the assistant's `list_programs` read tool and the seed writer `seed-content.ts`.

- L4 (2026-12-19): user: "sí, sube la rama y abre el PR". T1 pushed, PR #137 against feat/per-side-reps. T2 waits for #135, #136, #137 merged and deployed to staging.
