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
| T1 | S1 | inline | pending | |
| T2 | S1 S2 S3 | inline | pending | |
| T3 | S2 S3 | inline | pending | |
| T4 | S3 | inline | pending | |
| T5 | S3 | inline | pending | |
| T6 | S3 | inline | pending | |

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
