# E25 Drop the program kind

Objective: programs no longer carry a fixed kind (`annual_guide`, `core_sano`, `mujer_fuerte`); a program is told apart by its title and categories, so a new program (Laura's "Sistema de Fuerza Progresiva 2027") needs no migration.
Branch: feat/e25-drop-program-kind (stacked on feat/per-side-reps, PR #136); T1 in PR #137, T2 in PR #138. Status: closed. Delivery: ask-on-risk, expand then contract (two deploys). Runners: pgTAP (`supabase test db`), vitest, Playwright.

## Specs

- S1 (user, L1): "Quitar el tipo" — the program kind is removed: the CMS program form has no "Tipo" field, the program list shows no kind, the assistant's program draft has no kind.
- S2 Expand: the app stops reading and writing `programs.kind`; the column stays (nullable) until the app that ignores it is deployed. Existing programs keep working unchanged.
- S3 Contract (after S2 is deployed to staging): `programs.kind` and the enum `program_kind` are dropped; tests, seeds and e2e fixtures stop inserting a kind.
- S4 Docs (technical spec data model) and seeds without kind.

## Tasks

- [x] T1 S1, S2, S4 Expand: migration `programs.kind` drop not null; domain, repository, CMS form and list, assistant draft tools, seeds, docs and their tests without kind. Route: inline (mechanical, one behavior). Risk: item 3 (assistant tool schema and seed JSON format lose a field). Commit 163411c.
- [x] T2 S3, S4 Contract: migration `20261219180000_drop_program_kind.sql` drops `programs.kind` and `program_kind`; pgTAP and e2e fixtures without kind; technical spec without the deprecated column. Route: inline (mechanical), independent verifier for item 1. Risk: item 1 (drops a stored column). Commit dbb9fea, PR #138.

## Log

- L1 (2026-12-19): user, after learning the kind only labels programs in the CMS list, chose "Quitar el tipo (Recomendado)" over adding "Fuerza progresiva" to the list or a free-text kind.
- L2 (2026-12-19): map: kind is read only in `src/app/admin/programas/page.tsx` (label), written by the program form, `parseProgramInput`, the repository, the assistant draft tool and the seeds; no SQL function or behavior depends on it. Forecast ~250 authored lines (T1 ~120, T2 ~130 mostly fixture lines).
- L3 (2026-12-19): T1 inline. RED: 40 vitest failing while the kind was still required (domain, assistant create/edit program, seeds); pgTAP "a program needs no kind" fails with the not-null constraint (checked in a rolled-back transaction), passes after `20261219170000_program_kind_optional.sql`. GREEN: vitest 1392, pgTAP 874, tsc and `next build` clean, eslint 0 errors. The CMS options test now keeps "Semanas por bloque" instead of "Tipo"; the program form test asserts there is no "Tipo". e2e CMS + assistant 18/18; full e2e (3 workers) 142 pass, 1 fail `coach-panel.spec.ts:106`, which fails the same way on the base build (local environment, see feat/per-side-reps). Also removed: the kind from the assistant's `list_programs` read tool and the seed writer `seed-content.ts`.

- L4 (2026-12-19): user: "sí, sube la rama y abre el PR". T1 pushed, PR #137 against feat/per-side-reps. T2 waits for #135, #136, #137 merged and deployed to staging.

- L5 (2026-12-19): user: "sí, fusiona los tres en ese orden". #135, #136, #137 merged into main (9c226da); Publish image applied migrations to staging and deployed it to Coolify, health check green.
- L6 (2026-12-19): T2 inline. RED: `program-kind-dropped.test.sql` (renamed from `program-kind-optional`) fails `hasnt_column` and `hasnt_type` before the migration. GREEN: pgTAP 876, vitest 1392, tsc and `next build` clean. Fixtures: 30 pgTAP and 20 e2e files lose the kind column and value. Full e2e (3 workers): 141 pass, 2 fail: `coach-panel.spec.ts:106` (local environment, as in L3) and `cms.spec.ts:471` (library categories, unrelated to programs; passes 3/3 alone; under parallel load another test deleted its video).

- L7 (2026-12-19): T2 commit dbb9fea. Independent verifier: PASS on S1–S4, no blockers (no runtime reference to programs.kind or program_kind; every rewritten INSERT keeps columns and values aligned; pgTAP 876, vitest 1392). E25 complete in code; PR #138 against main.
- L8 (2026-12-19): PR #138 merged after green CI (d3a5c8c); Publish image applied `20261219180000_drop_program_kind.sql` to staging and deployed it to Coolify. User: "sí, anótalo y cierra la E25". Feature closed.
