# E26 Production environment

Objective: a production environment for real students at `https://app.lauravizcaya.com`: its own Supabase project (Free plan for now), its own Coolify app on the VPS, and a release workflow that promotes the image already tested on staging.
Branch: feat/e26-production. Delivery: ask-on-risk. Runners: workflow lint (actionlint if available), `supabase config diff`, health check on the deployed URL.

## Specs

- S1 (user, L1, L2): "quiero que ya crees un ambiente de produccion"; "de momento quiero usar el mismo plan free de supabase y si ese seria el dominio app.lauravizcaya.com".
- S2 Database: a separate Supabase Cloud project for production on the Free plan, in org `lafabrica`, region `us-east-1` (same as staging), never shared with staging; auth settings declared in `supabase/config.toml` under `[remotes.production]` (site URL and redirect `https://app.lauravizcaya.com`, Resend SMTP) and applied with `supabase config push`.
- S3 Release workflow: pushing a tag `v*` promotes the image digest built for that commit on `main` (no rebuild), applies pending migrations to production, deploys the Coolify production app and checks `/api/health`. Staging keeps deploying on every merge to `main`.
- S4 App: a separate Coolify application for production with its own environment variables and resource limits, serving `app.lauravizcaya.com` with HTTPS.
- S5 Docs: ADR 0001 and technical spec §3.4 record production on the Free plan for now (pauses after inactivity, no automatic backups) and the release procedure.
- Assumption: the hardening checklist (spec §3.5), live payment keys and production Turnstile/Bunny settings are listed as pending steps; they are not done in this feature unless the user asks.

## Tasks

- [ ] T1 S2 Create the production Supabase project, `[remotes.production]` in `config.toml`, config push, migrations applied. Route: inline. Risk: item 2 (auth settings, credentials). Done: project, remote, 53 migrations. Pending: `config push` (needs a production Resend SMTP key), IP forwarding in the dashboard, dedicated `SUPABASE_AUTH_SECRET_KEY`.
- [ ] T2 S3 Release workflow (`.github/workflows/release.yml`) and repository secrets/variables. Route: inline. Risk: item 5 (deploy, CI). Workflow written; staging deploy moved to `.github/scripts/coolify-deploy.sh` (same steps). Pending: variables `COOLIFY_PRODUCTION_APP_UUID`, `PRODUCTION_URL`; a first release run.
- [ ] T3 S4 Coolify production app, DNS `app.lauravizcaya.com`, environment variables. Route: inline (needs Coolify access and DNS from the user). Risk: item 5.
- [x] T4 S5 Docs: ADR 0001 and spec §3.4 (production row, release step). Route: inline. Risk: none.

## Log

- L1 (2026-12-20): user: "quiero que ya crees un ambiente de produccion".
- L2 (2026-12-20): user: "de momento quiero usar el mismo plan free de supabase y si ese seria el dominio app.lauravizcaya.com". Checked: org `lafabrica` has `movimiento-sano-staging` active and `CRM-Test` inactive, so a second active Free project fits.
- L3 (2026-12-20): created Supabase project `movimiento-sano-production` (ref `ltsivzfdgzytkugrqjms`, us-east-1, Free). Database password and session pooler URL (`aws-2-us-east-1.pooler.supabase.com`) kept in `~/.movimiento-sano-production/` (mode 600), outside the repo, for the user to move to the password manager. `supabase db push` applied all 53 migrations; dry run afterwards: up to date. Did not create the Resend key here (the key would land in the conversation). Auto mode blocked `gh secret set PRODUCTION_DB_URL` and a docker-run actionlint; workflows checked only as valid YAML (js-yaml).
- L4 (2026-12-20): user approved ("si"): `gh secret set PRODUCTION_DB_URL` from the private file; listed in the repository secrets.
- L5 (2026-12-20): user: "ya debes tener acceso a la api o cli de coolify". Verified: `coolify` CLI, context `vps` (https://coolify.flujoagil.tech, default). Created app `movimiento-sano-production` (uuid `4s1wqbbjuy0accfrxoompbzz`) in project "Laura Vizcaya", environment `production`, image `ghcr.io/jcarloslopezbc/movimiento-sano:production`, port 3000, domain `https://app.lauravizcaya.com`, 512m / 0.5 CPU, health check `/api/health`: same settings as staging, not deployed. (`--environment-uuid` fails with 422 "environment: This field is not allowed"; `--environment-name` works.) Repository variables `COOLIFY_PRODUCTION_APP_UUID` and `PRODUCTION_URL` set. DNS: `app.lauravizcaya.com` has no record; the zone is on Google Cloud DNS nameservers and there is no gcloud here, so the user adds an A record to 31.220.21.206 (staging's IP). Pending: the app's environment variables.
- L6 (2026-12-20): user: "si copia las variables y despues dime paso a paso cuales hacen falta y como las obtengo". Copied from the staging app to production without printing values: BUNNY_REVIEW_API_KEY, BUNNY_REVIEW_EMBED_TOKEN_KEY, BUNNY_REVIEW_LIBRARY_ID, BUNNY_STREAM_API_KEY, BUNNY_STREAM_CDN_HOSTNAME, OPENROUTER_API_KEY, RESEND_API_KEY (sha256 of key=value pairs identical in both apps). Set: CRON_SECRET (new, `openssl rand -hex 32`), APP_URL, SUPABASE_URL. Copied the scheduled task `alerts-digest` (`30 13 * * *`, same command). Missing: SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, SUPABASE_AUTH_SECRET_KEY, TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
- L7 (2026-12-20): user: "si, carga las claves de supabase". `supabase projects api-keys` masks secret keys (middle dots); a format check caught it before loading. With `--reveal`: both keys checked against the production project (REST with the secret key 200, Auth settings with the publishable key 200), then set in Coolify as literals without printing them. Still missing: SUPABASE_AUTH_SECRET_KEY, TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
- L8 (2026-12-20): user created the secret key `app_auth`; loaded it as SUPABASE_AUTH_SECRET_KEY in Coolify (checked: Auth settings 200; not printed). IP Address Forwarding must be enabled in the dashboard (not covered by config push).
