# Project bootstrap

Objective: initialize the Next.js app and repository tooling for the Movimiento Sano platform.
Branch: `feat/project-bootstrap` · Delivery: local work-unit commits, no push · Test runner: Vitest (unit), Playwright (e2e).

## Specs

- S1: "inicializa el proyecto Next.js y configura el repo si es necesario"
- S2: "obten siempre la documentacion mas actual y las mejores practicas mediante el mcp de context7"
- S3 (from accepted spec `docs/technical-spec.md` §3.1–3.4 and ADR 0001): Next.js App Router + TypeScript strict + Tailwind; Supabase via `@supabase/ssr` (local CLI for dev, staging project `whlwseelcddbssdxicde`); feature-folder (screaming/hexagonal) layout; standalone Docker image; CI on GitHub Actions (typecheck, lint, unit, build). Deployment workflows (GHCR push, Coolify webhook) are out of scope until a GitHub remote and secrets exist (assumption).

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done | b013296 |
| T2 | S1 S2 S3 | inline | done | 3551559 |
| T3 | S2 S3 | inline | done | aae2fe9 (with T4) |
| T4 | S3 | inline | done | aae2fe9 (with T3) |
| T5 | S3 | inline | done | 1943342 |
| T6 | S3 | inline | done, verified | 2782fd4 + fixes |

- T1: git repo (`main` with existing docs), feature branch.
- T2: Next.js 16 scaffold (pnpm), strict TS, standalone output, health route, feature folders.
- T3: Supabase local config, SSR clients, `proxy.ts` session refresh, env validation, `.env.example`.
- T4: Vitest + Playwright with smoke tests.
- T5: Dockerfile + `.dockerignore`; image builds and `/api/health` responds.
- T6: GitHub Actions CI.

Route evidence: one understood change per task, no parallel units, no writer trigger → inline. Risk: item 5 (dependencies, CI) → independent verifier at feature end.

## Log

- L1 (2026-11-24, user): "inicializa el proyecto Next.js y configura el repo si es necesario obten siempre la documentacion mas actual y las mejores practicas mediante el mcp de context7"
- L2: Context7 consulted: Next.js v16.4.5 (create-next-app flags, `proxy.ts` replaces middleware, `output: 'standalone'`), `@supabase/ssr` v0.12.7 + Supabase guides (getAll/setAll, publishable key, session refresh in proxy). npm latest: next 16.4.6, @supabase/ssr 0.12.7, @supabase/supabase-js 2.119.2, vitest 5.1.1, @playwright/test 1.65.1. Toolchain: node 26.12.1, pnpm 12.20.0, docker 29.9.3.
- L3: T2 scaffolded in a scratch dir (create-next-app refuses non-empty dirs with `supabase/`, `odd/`) and copied in. `LayoutProps` global needs `next typegen` before `tsc` → `typecheck` script runs typegen first. Health route uses `connection()` (Cache Components on). Standalone server smoke: `/api/health` → `{"status":"ok"}`.
- L4: T3/T4 order swapped to write tests with the code. RED: `pnpm test` failed (module `./env` missing). GREEN: 3/3. Decision: Supabase env read at runtime (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, not `NEXT_PUBLIC_*`) so one image is promoted staging → production; browser client gets values via props. TS target raised to ES2022. Checks: typecheck, lint, 3 unit, build (Proxy registered), e2e 2/2 (Pixel 7).
- L5: T5: no local buildx → removed BuildKit cache mount; Node 26 alpine (LTS) has no corepack → pnpm via npm. Image 305 MB, runs as `nextjs`, `/api/health` ok, `/` 200. `public/robots.txt` disallows all (private app).
- L6: T6: action versions from GitHub releases (checkout v7, setup-node v7, pnpm/action-setup v6, upload-artifact v7, setup-buildx v4, build-push v7); inputs checked against each action.yml. YAML parsed OK; actionlint container pull was denied. Not executed on GitHub (no remote yet).
- L7: RDD assess (base `main`, committed-only, escalated item 5): risk high, review_due true. Independent verifier launched.
- L8: Verifier verdict: S1 pass, S2 pass (log evidence), S3 pass within declared scope; no blockers. Advisories fixed with probes as regression tests:
  - Standalone e2e served no static assets (CSS/JS/fonts/robots 404). RED: new e2e "home page loads all static assets" failed with 404s. Fix: `postbuild` copies `public` and `.next/static` into `.next/standalone` (Next docs); Dockerfile copies standalone only. GREEN: e2e 3/3.
  - Health reported ok with missing Supabase env. RED: `health.test.ts` failed (module missing). Fix: `checkHealth` validates config; `/api/health` returns 503 with reason. GREEN: unit 6/6. Container probe: with env 200, without env 503, robots 200, CSS 200.
  - Added env test for blank key (passed on first run; kept as regression).
  - CI docker job now loads the image and smoke-tests `/api/health`, `/`, `/robots.txt`.
  - Not changed (advisory, accepted): matcher prefix `api/health*`; proxy runs on non-image public files; sharp absent until `next/image` is used; Google Fonts fetched at build; CI node pinned to major 26.
  - Scratch removed: verifier tmp dir and `movimiento-sano:verify` image.
- L9: Native review (RDD). Whole range `main..HEAD` refused with `lens_context_budget_exceeded` (6198 lines, 5039 from `pnpm-lock.yaml`). Reviewed as smaller candidates, each with user consent (granted):
  - Slice A `aae2fe9..72ef73c` (Docker, CI, fixes; 249 lines): lenses risk, resilience, reliability → approved, acknowledged (lineage review-4a748441a52f934c).
  - Slice B `3551559..72ef73c` (Supabase SSR, tests; 1660 lines): lenses risk, reliability → approved, acknowledged (lineage review-1b9a2f5dfa6126f1).
  - Not natively reviewed: scaffold commit `3551559` (create-next-app output + initial lockfile, ~4.5k generated lines); covered by the independent verifier (L8).
  - `.atl/` (gentle-ai skill registry) left untracked and excluded from review.
