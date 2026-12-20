# ADR 0001: Hosting and environments

Status: accepted (production database on the Free plan for now, 2026-12-20)
Date: 2026-11-24

## Context

The platform is a Next.js PWA plus Supabase (Postgres, Auth, Storage). The team already owns a Hostinger VPS (KVM 2: 2 vCPU, 8 GB RAM, 100 GB NVMe) running self-hosted Coolify. That VPS also hosts the FlujoAgil CRM and its self-hosted Supabase, the Coachframe install site, the lauravizcaya.com landing and Umami. Measured baseline: ~35% CPU, ~4.3 GB RAM (2026-11-17..24). The data includes sensitive health information (pain reports, postpartum status) of the client's students.

## Decision

1. **Architecture**: modular monolith (single Next.js deployable, feature modules with ports and adapters). No microservices.
2. **App hosting**: Coolify on the existing Hostinger VPS, behind Cloudflare. Docker image built in GitHub Actions and pushed to GHCR; Coolify only pulls and runs it.
3. **Database**:
   - local: Supabase CLI.
   - staging: dedicated Supabase Cloud project on the Free plan.
   - production: Supabase Cloud. Pro is recommended (daily backups, PITR, no pausing); on 2026-12-20 the team chose the Free plan for now: project `movimiento-sano-production` (ref `ltsivzfdgzytkugrqjms`). Accepted risks until it moves to Pro: no automatic backups of student data (including health answers) and the project pauses after a period without activity. Moving to Pro needs no app change; update the pooler values in `supabase/config.toml` `[remotes.production]`.
4. The CRM's self-hosted Supabase instance is not used for this project.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Vercel | Paid Pro plan required for commercial use, usage-based cost; the team prefers the owned VPS |
| Railway / Render / DO App Platform / AWS Amplify | Viable, no clear advantage over the owned VPS + Coolify |
| Reuse the CRM's self-hosted Supabase | Shared `auth.users`, JWT secret, migrations, storage and auth config; tests would not resemble production; risk to the CRM |
| Second self-hosted Supabase on the VPS | Full stack (~3–4 GB RAM) does not fit next to current workloads; a trimmed stack fits without headroom; no off-server backups configured; would still need migration to Cloud for production |

## Consequences

- Fixed hosting cost and no vendor lock-in for the app (standalone Docker image).
- The team operates the VPS: hardening, updates and monitoring (spec §3.5) are mandatory before production.
- Single point of failure for the app; mitigated by a stateless design, offline logging and a disaster recovery runbook.
- Data durability is delegated to Supabase Cloud (backups, PITR on Pro), isolated from the VPS.
