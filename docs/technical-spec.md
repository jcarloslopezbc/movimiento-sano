# Guía Anual Platform — Technical Specification

Status: draft v0.1 · 2026-11-24
Client: Laura Vizcaya (physiotherapist, brand "Movimiento Sano")
Client-facing requirements: Claude Doc "Plataforma de Entrenamiento Laura Vizcaya — Documento de Requerimientos"

## 1. Context

### 1.1 Source material analyzed

| Source | Content | Notes |
| --- | --- | --- |
| `Guía Anual final.pdf` (Canva, 65 pp) | 12 monthly blocks × 4 weeks × 4 strength days; per-block goal, RPE, progression rules, quote; paper logging tables; video library | 106 link annotations |
| `Rutina gym (4).pdf` (Canva, 21 pp) | 8-week gym routine, 4 days/week (2 lower, 2 upper + cardio) + 1 pilates day | 8 link annotations |
| lauravizcaya.com | Marketing site (Astro). Women only, postpartum / pelvic floor focus, Querétaro + online | No login, no payments |
| movimientosano.online | Wix (Bookings, Members, Fit by Wix). Sells CORE SANO Y FUERTE, MUJER FUERTE, online consults (MXN 500 / 45 min) | MUJER FUERTE delivered via Traineeks app |

### 1.2 Content inventory (from PDFs)

- **Daily workout videos**: Bunny Stream, library id `79941`, URLs `https://iframe.mediadelivery.net/play/79941/<videoGuid>`. Each block's weekly table links days 1–4 to a video.
- **Gym routine downloads**: 4 unique Google Drive files, linked in months 1, 3, 5, 7, 9, 11 (one 8-week routine spans two 4-week blocks). Out of scope: routines are followed in the app, not downloaded (decision 2026-12-03, `odd/tasks/e2-content.md` L65).
- **Library** (~56 videos, Bunny; the 4 categories below are the starting ones, the coach manages them, `odd/tasks/e19-library-categories.md`):
  - Hypopressives: 13 (basic 4, intermediate 3, advanced 6), 21–48 min
  - Joint mobility: 16, tagged by body zone (hip, spine, shoulders, ankle, legs, neck, full body), 13–26 min
  - Abdominal girdle / pelvic floor: 17, 7–28 min
  - Therapeutic: 10, tagged by condition (low back pain, knee valgus, knee, piriformis syndrome, back pain, ankle, plantar fasciitis, hand/wrist, hyperkyphosis), 10–50 min
- **Exercise demos** in the gym routine: YouTube (5), Loom (1), Bunny (1).
- **Gym routine exercise row schema**: exercise name, reps scheme (e.g. `15×1 + 10×3`), rest, tempo (e.g. `3-1-2-0`, `TUT2`), intensity (RIR / RPE / %RM), 4 weight cells, coaching notes, color tag (red = strength, yellow = hypertrophy), supersets, "send video for review" flag, cardio finishers (burpees, stair climber). The standard routine format (§4.1 `day_exercises`, `odd/tasks/e2-routine-standard.md`) covers it, plus ranges, max reps, timed sets, durations and an alternative exercise; the weight cells are the student's log (§4.3), not content.

### 1.3 Content issues found in the PDFs (not blocking)

The PDFs are the reference for how the program runs today, not content to copy exactly: every program, block, routine, day, exercise and library item is configurable in the CMS (decision 2026-12-03, `odd/tasks/e2-content.md` L65). The seed (§9, `supabase/seed/README.md`) loads a starting point; the coach adjusts it. The issues found in the PDFs are settled there, not by the seed:

| Issue in the PDFs | Where it is configured |
| --- | --- |
| Blocks 7–10 share title and near-identical copy | Each block's title and copy |
| Block 1 says RPE 6–7; the gym routine's weeks 1–2 say RPE 7–8 (exercises up to 10) | The block's RPE range is the month's reference; each exercise's RPE is the prescription, and the CMS warns when it falls outside the range |
| Home routines are referenced but were not provided | Routines per environment (`gym`, `home`) |
| Mapping of the 4 Drive routines to months 1, 3, 5, 7, 9, 11 | Which routine weeks each block uses (`block_templates`); downloads are out of scope (§1.2) |
| Basic / intermediate / advanced variants | Routines per level, or one routine for every level; the student's environment and level come from onboarding (`onboarding_answers`, E4) |

## 2. Product decisions (engineering view)

| Decision | Choice | Rationale | Alternative considered |
| --- | --- | --- | --- |
| Delivery channel | Installable PWA | One codebase for iOS, Android and desktop; avoids App Store IAP rules for digital content (Apple guideline 3.1.1) and the 15–30% fee; instant content updates | Native app (React Native / Expo): better push and offline, but needs IAP or reader-app gymnastics and store reviews. Revisit in Phase 3 via Capacitor wrapper |
| Build vs. buy | Build | Requires domain-specific progression rules, therapeutic library mapping, client branding and data ownership | Trainerize / Kajabi / Traineeks: faster to launch, generic UX, monthly fees, no custom progression engine |
| Video hosting | Keep Bunny Stream | Content already there; supports embed token authentication | Mux, Cloudflare Stream: migration cost with no gain |
| Payments | Stripe Checkout (cards) plus bank transfer confirmed by the admin (2026-12-03: OXXO dropped, `odd/tasks/e3-payments.md` L9-L11) | Mature webhooks, Checkout, Billing for subscriptions; transfers cover students without a card at no fee | Mercado Pago: higher local trust, weaker subscription API. Kept behind a `PaymentGateway` port so it can be added; OXXO can return without schema changes |
| Pricing model | Programs = one-time payments of block ranges. Memberships (E18, 2026-12-09) = plans of programs picked by the admin, sold monthly, bimonthly or annually, with a price per payment type: prepaid card, bank transfer, or auto-renewing card subscription. Technique review = one-time payment per review | Client decisions 2026-11-24 and 2026-12-09 (`odd/tasks/e18-membership.md`) | — |
| Brand | App name "Movimiento Sano" | Client decision 2026-11-24 | — |
| Scope vs. existing tools | Phase 1 = Annual Guide only. Traineeks stays for personalized training; a Harbiz-style personalized coaching app is a later product (Phase 3) | Client decision 2026-11-24 | — |

## 3. Architecture

### 3.1 Stack

| Layer | Technology |
| --- | --- |
| Frontend + BFF | Next.js (App Router, React Server Components, Server Actions), TypeScript strict |
| UI | Tailwind CSS + shadcn/ui; charts with Recharts |
| PWA | Web App Manifest + service worker (Serwist); IndexedDB (plain API, no wrapper) for the offline workout queue and the copy of her week behind Today offline |
| Backend data | Supabase: Postgres, Auth (email magic link + password), Row Level Security, Storage, Edge Functions, pg_cron |
| Video | Bunny Stream (embed with signed token); Bunny TUS upload for Phase 2 technique reviews |
| Payments | Stripe Checkout + Billing + webhooks |
| Email | Resend (transactional) |
| Hosting | Next.js on the team's Hostinger VPS (KVM 2) via self-hosted Coolify, behind Cloudflare proxy. Database on Supabase Cloud (see §3.4 and `docs/adr/0001-hosting-and-environments.md`) |
| Observability | Sentry (errors), PostHog (product analytics, funnels) |
| CI | GitHub Actions: typecheck, lint, unit, integration (Supabase local), Playwright e2e |

Verify current versions and APIs with official docs at implementation time (Next.js, Supabase, Serwist, Stripe, Bunny).

### 3.2 System view

```
 Student PWA ──┐   Cloudflare proxy    ┌── Stripe (Checkout, webhooks)
               ├── Next.js (Coolify) ──┼── Supabase Cloud (Postgres + RLS, Auth, Storage, Edge Fns, pg_cron)
 Admin panel ──┘        │              ├── Bunny Stream (signed embeds, uploads)
                        │              └── Resend (email)
                        └── Sentry / PostHog
```

### 3.3 Code organization (screaming + hexagonal)

Feature folders name the domain, not the framework. Each feature has `domain` (pure TS, no I/O), `application` (use cases), `infrastructure` (adapters: Supabase, Stripe, Bunny) and `ui` (containers + presentational components).

```
src/
  features/
    enrollment/        # purchase, access grants, block unlock
    program/           # programs, blocks, weeks, days, exercises (content)
    workout-session/   # today screen, set logging, rest timer, offline queue
    progression/       # overload suggestion engine (pure domain)
    check-in/          # weekly / monthly close-out, fatigue, pain
    library/           # library videos, filters, pain → session mapping
    progress/          # charts, adherence, PRs
    coach-admin/       # admin CMS, students, alerts, broadcast
    technique-review/  # Phase 2
  shared/
    kernel/            # Result type, ids, clock port
    ui/                # atoms, molecules (atomic design)
    infrastructure/    # supabase client, bunny signer, stripe client
app/                   # Next.js routes: thin, delegate to features
```

Ports: `PaymentGateway`, `VideoSigner`, `ContentRepository`, `SessionLogRepository`, `Clock`, `Notifier`. Domain and application layers depend only on ports.

Deployment style: modular monolith (one deployable Next.js app). Modules talk only through ports and never read another module's tables, so a module can be extracted later if it needs independent scaling.

### 3.4 Environments and deployment

| Environment | App (Next.js) | Database (Supabase) | Data |
| --- | --- | --- | --- |
| local | `next dev` | Supabase CLI (`supabase start`, Docker) | Seed scripts |
| staging | Coolify app `movimiento-sano-staging` (uuid `alwjzyqprc4qph9i4xrdci1s`, project "Laura Vizcaya", env `staging`) at `https://staging.lauravizcaya.com`, image `ghcr.io/jcarloslopezbc/movimiento-sano:main`, limits 512 MB / 0.5 CPU | Supabase Cloud, Free plan: project `movimiento-sano-staging` (ref `whlwseelcddbssdxicde`, `us-east-1`, org `lafabrica`) | Seed + test users; pilot cohort |
| production | Coolify app `movimiento-sano-production` (uuid `4s1wqbbjuy0accfrxoompbzz`, project "Laura Vizcaya", env `production`) at `https://app.lauravizcaya.com` (DNS A record to the VPS, `31.220.21.206`), limits 512 MB / 0.5 CPU, image `ghcr.io/jcarloslopezbc/movimiento-sano:production` (moved only by a release tag) | Supabase Cloud, Free plan for now (decision 2026-12-20, ADR 0001): project `movimiento-sano-production` (ref `ltsivzfdgzytkugrqjms`, `us-east-1`, org `lafabrica`). No automatic backups and pauses after inactivity until it moves to Pro | Real students |

Rules:

- Do not use the self-hosted Supabase instance on the VPS: it belongs to the FlujoAgil CRM (shared auth, JWT secret and migrations).
- Migrations live in `supabase/migrations`, are applied by CI to staging on merge to `main` and to production on release tag. Never edit schemas from Studio in staging or production.
- Supabase Free projects pause after a period of inactivity; acceptable for staging (verify the current limit on Supabase pricing).

CI/CD pipeline (GitHub Actions):

1. On PR: typecheck, lint, unit, integration against local Supabase, Playwright e2e.
2. On merge to `main` (`.github/workflows/publish.yml`): build the multi-stage `Dockerfile` and push `ghcr.io/<owner>/movimiento-sano:main` and `:sha-<short>` to GHCR. Then job `migrate-staging` runs `supabase db push --db-url "$STAGING_DB_URL"` (repository secret: the staging session pooler connection string from the dashboard, Connect → Session pooler, with the database password), and only after it job `deploy-staging` calls the Coolify API (`POST /api/v1/deploy?uuid=…`), waits for the deployment to finish and checks `$STAGING_URL/api/health`. Configuration: repository variables `COOLIFY_URL`, `COOLIFY_STAGING_APP_UUID`, `STAGING_URL` and secret `COOLIFY_TOKEN` (Coolify API token with `read` + `deploy` permissions: `deploy` alone returns 403 when polling the deployment status; ideally scoped to the staging app). The VPS needs a `docker login ghcr.io` with a read-only token because the package is private.
3. On release tag `v*` (`.github/workflows/release.yml`; `git tag v1.0.0 <commit on main> && git push origin v1.0.0`): job `check` refuses a tag whose commit is not on `main` or whose `:sha-<short>` image does not exist yet; `migrate-production` runs `supabase db push --db-url "$PRODUCTION_DB_URL"` (repository secret, session pooler string of the production project); `deploy-production` points `:production` and `:<tag>` at the same digest staging ran (`docker buildx imagetools create`, no rebuild), deploys the Coolify app `COOLIFY_PRODUCTION_APP_UUID` and checks `$PRODUCTION_URL/api/health`. Both environments deploy through `.github/scripts/coolify-deploy.sh`. Configuration: variables `COOLIFY_PRODUCTION_APP_UUID`, `PRODUCTION_URL`; secret `PRODUCTION_DB_URL`; `COOLIFY_TOKEN` needs `read` + `deploy` on the production app too.
4. Never build on the VPS: 2 vCPU with ~35% baseline load from other workloads (measured 2026-11-17..24).

Portability: no Vercel-only APIs (Edge Config, KV, Blob). The standalone Docker image runs on any container host.

### 3.5 VPS hardening (shared Hostinger KVM 2)

Current state (read-only inspection 2026-11-24): Ubuntu 24.04 + Coolify; Hostinger firewall allows 22, 80, 443 from any source; weekly Hostinger snapshots; no S3 backup destination configured in Coolify. Also hosts the FlujoAgil CRM, its self-hosted Supabase, Coachframe install site, lauravizcaya.com landing and Umami.

Required before production:

- Cloudflare proxy in front of the app domains (DDoS protection, static caching, hides origin IP); restrict 80/443 to Cloudflare IP ranges if feasible.
- SSH: key-only, root login disabled or restricted, port 22 limited to team IPs or moved behind Tailscale / Cloudflare Tunnel; fail2ban; `unattended-upgrades`.
- Coolify dashboard reachable only through its domain with 2FA enabled.
- Separate Coolify applications for staging and production, each with its own environment variables; secrets also stored in the team password manager (recovery).
- External uptime monitoring (e.g. Better Stack) on `/api/health` for both environments; Sentry for errors.
- Resource limits (memory/CPU) on the app containers so they cannot starve the CRM, and vice versa.
- Disaster recovery runbook: recreate the app on a new VPS from GHCR image + env vars (target < 1 h). The app is stateless; data lives in Supabase Cloud.
- Recommended for the existing workloads (out of scope but same server): configure an S3 destination (Cloudflare R2 / Backblaze B2) for the CRM and Umami databases; consider disabling Supabase `analytics` and `vector` services on the CRM instance if unused, to reduce baseline CPU.

### 3.6 Design system, PWA shell and login (E1)

Design system (`src/app/globals.css`, `src/shared/ui/primitives/`):

- Tokens come from lauravizcaya.com and the Movimiento Sano logos: cream background `#fff8f5`, ink `#1b1530` (soft ink `#4a4560` for secondary text), brand red `#ff0a45`, soft red `#ffe3ea`, muted surface `#f8ede9`, lines and borders `#f1e4e0`, input borders `#e4d3ce`, a decorative rainbow gradient (`--rainbow`: blue, green, yellow `#facc15`, orange `#fb923c`, brand red, purple), radius 14/24 px, soft shadows. Fonts: Quicksand (headings, buttons) and Source Sans 3 (body), via `next/font`.
- Accessibility: white text on `#ff0a45` is 3.9:1 (fails WCAG AA), so filled buttons use `#e6003d` (4.74:1) and red text uses `#d4003a`. `#ff0a45` stays for the logo, focus ring and decoration.
- shadcn/ui (style `base-nova`, Base UI primitives) with components under `@/shared/ui/primitives`. Light theme only: `dark:` classes apply only under a `.dark` ancestor, never from the phone's dark mode.

PWA shell:

- `src/app/manifest.ts` (es-MX, standalone, cream theme) and icons in `public/icons/` generated from the logo mark (192, 512, maskable 512, apple-touch 180).
- Service worker source `src/app/sw.ts` (Serwist). `pnpm build` runs `scripts/build-sw.ts` after `next build` and writes `public/sw.js` (generated, not committed). The Serwist route-handler integration was dropped because its prerender was intermittent.
- `/sw.js` is served with `Cache-Control: no-cache, no-store, must-revalidate` and `Content-Security-Policy: script-src 'self'`.
- Caching: precache of the app shell and of two static pages versioned per build, `/~offline` and `/~hoy` (Today offline, §5.4), Serwist `defaultCache` for public assets. Private paths (`/app`, `/login`, `/auth/*`, including `/app/today-snapshot`) and other origins (Supabase API) are network-only, so a shared phone never shows another student's data from cache; the URLs `SerwistProvider` posts to the worker (`cacheOnNavigation`) go through the same network-only rule.
- Offline fallbacks for documents (`src/shared/infrastructure/offline-fallback.ts`): a failed load of Today (`/app`, any query) gets `/~hoy` at the same URL; any other page gets `/~offline`, which links back to Today. Offline, links to the other `/app` screens show a notice instead of navigating (`OfflineLinkGuard`). `SerwistProvider` runs with `reloadOnOnline` off: only the pages the worker served offline (`/~offline`, Today offline) reload when the connection returns (`ReloadWhenOnline`), and Today offline waits until the sets she typed are saved, so nothing typed is lost. Navigation preload is on.

Login (`src/features/auth`):

- Bot protection (Cloudflare Turnstile, `odd/tasks/e16-turnstile.md`, `docs/operations/turnstile.md`): the login and sign-up forms show the Turnstile widget when the server has `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (read per request). Sending a code, resending it, signing in with a password and signing up wait for a fresh token, which the server action verifies with Cloudflare siteverify (with the visitor's IP) before calling Supabase; a missing or refused token answers "No pudimos confirmar que eres una persona. Espera a que termine la verificación de seguridad e inténtalo de nuevo." Entering the code needs none. Supabase's own captcha (provider Turnstile, same secret) is enabled in the hosted project for callers of the Auth API with the publishable key; the app's Auth calls use the secret key (IP forwarding), which Supabase exempts, so one token is never verified twice.
- Self sign-up (`/registro`, linked from the home page and `/login`; odd/tasks/e12-sign-up.md): name (1-80 characters, stored as `display_name`) and email. The server creates the account with the admin API (`createServiceSupabase`, `SUPABASE_SECRET_KEY`; email marked confirmed, since only the emailed code gives a session) and then sends the usual login code. An email that already has an account gets the same answer and only receives a login code; its name is not changed (no account enumeration). At most 5 valid sign-ups per visitor IP and hour (in-memory fixed window on the app server, reset on restart; the IP is the last `X-Forwarded-For` entry, as for the Auth calls below; no IP, no limit), then "Hiciste varios intentos seguidos. Espera una hora y vuelve a intentarlo." Supabase public sign-up stays off: `signInWithOtp` runs with `shouldCreateUser: false`, the login form answers the same for unknown emails, and `/auth/v1/signup` is refused.
- One email carries a magic link and a 6-digit code (template `supabase/templates/magic_link.html`). The link goes to `/auth/confirm?token_hash=…&type=email`. The code is typed on `/login`; this covers installed iOS apps (which do not share Safari's session) and email scanners that consume links.
- Optional password: a signed-in student can create or change it at `/app/cuenta` (8 characters minimum, counted as characters; spaces inside count, leading and trailing blanks do not; 72 bytes maximum, bcrypt's limit). Supabase enforces the same minimum (`minimum_password_length = 8`). `/login` offers "Entrar con contraseña". A wrong password, an account without a password and an unknown email all get the same message. Every password change emails the student a notice (`supabase/templates/password_changed_notification.html`) and ends their other sessions (Supabase default).
- Account screen `/app/cuenta` ("Cuenta y Seguridad", Stitch; odd/tasks/e13-account-screen.md): profile (display name, email, time zone, active profile from the onboarding answers) with an "Editar perfil" dialog that updates only `display_name` and `timezone` (column grants; zone limited to Ciudad de México, Monterrey, Tijuana, Cancún as IANA names, plus the stored one); the optional password in a collapsible section; her payments and enrollments (RLS: own rows; program/offer titles fall back when no longer readable); support contact from `support_settings` (single row, read by signed-in users, updated by staff on `/admin/soporte`; the WhatsApp number is stored as digits and only used for `https://wa.me/<digits>`); privacy notice; "Cerrar sesión en todos los dispositivos" (global sign-out, refused offline, flushes then wipes the phone's workout queue). Data export and account deletion requests are out of scope.
- Sign-out is global (revokes the student's sessions on every device); if that API call fails, it falls back to clearing this device's cookies.
- No enumeration: resending a code right away shows the same text whether or not the email has an account (Supabase only throttles existing accounts). Public sign-up is off (`[auth] enable_signup = false`); `[auth.email] enable_signup` must stay true, since false disables email login entirely.
- `/app/**` requires a session; the proxy (`src/proxy.ts`) redirects to `/login?next=…`. `next` accepts only same-site paths: it is parsed like a browser would (tab, CR and LF removed, `\` read as `/`) and must keep the app's origin.
- Error codes from Supabase Auth: unknown email → `otp_disabled` (422); wrong or expired code/link → `otp_expired` (403); wrong password, no password or unknown email on password sign-in → `invalid_credentials` (400); public sign-up → `signup_disabled` (422); rate limits → `over_email_send_rate_limit` / `over_request_rate_limit` (429).
- Hosted projects (T5): disable public sign-up in Authentication settings, keep the email provider on, set the minimum password length to 8, enable "Secure password change" with the reauthentication template, enable IP forwarding (`security_sb_forwarded_for_enabled`) and give the app a dedicated secret key as `SUPABASE_AUTH_SECRET_KEY`, enable the password-changed notification with the same template, and consider leaked-password protection.
- Reauthentication (`secure_password_change = true`): a session older than 24 h must enter the code Supabase emails (`reauthenticate()`, template `supabase/templates/reauthentication.html`) to create or change the password; `/app/cuenta` keeps the typed passwords, accepts the code and offers "Enviar otro código" (one per minute). Recent sessions change it directly.
- Timing: Supabase answers faster for emails without an account (about 9 ms vs 66 ms for password sign-in), so asking for a code and password sign-in answer no sooner than 500 ms (`withMinimumDuration`). Supabase calls slower than that still differ.
- Per-IP limits: Auth calls go through the app server, so Supabase would count every student as the server's IP. With `SUPABASE_AUTH_SECRET_KEY` (a dedicated secret API key) the auth client (`createAuthServerSupabase`: login, codes, password, `/auth/confirm`) and the proxy's session refresh send the student's IP in `sb-forwarded-for`, and the hosted project must enable `security_sb_forwarded_for_enabled`. The IP is the last `X-Forwarded-For` entry, the one our reverse proxy (Traefik) appends; Next only sets that header when it is missing. If a CDN is ever put in front, read its client-IP header instead. Data queries never use this key (it bypasses RLS). A malformed key falls back to the publishable key (no forwarding) and makes `/api/health` unhealthy; a revoked key makes Auth calls fail, so rotate it by creating the new key first, or unset the variable to return to the publishable key. Local Supabase cannot enable forwarding (it ignores the header). Verified in staging (2026-11-26): the Auth log of a login from the browser shows the student's IP, not the VPS, so Traefik's X-Forwarded-For entry reaches the app.
- Hosted projects need custom SMTP before real users: the built-in sender allows 2 emails per hour and only team addresses. Staging/production: Resend SMTP, the same template, Site URL = the app URL, and `/auth/confirm` in the redirect allow list.
- Staging setup: emails are sent from `no-reply@mail.lauravizcaya.com` (Resend domain `mail.lauravizcaya.com`, us-east-1, DNS on the Google nameservers of `lauravizcaya.com`; sending-only key scoped to that domain, kept in the password manager). Every auth setting except IP forwarding is declared in `supabase/config.toml` (`[remotes.staging]` overrides the local values) and applied with `RESEND_SMTP_KEY=… supabase config push --project-ref whlwseelcddbssdxicde` after reviewing `supabase config diff`. IP forwarding is not managed by config push: Authentication → Rate Limits → IP Address Forwarding. `SUPABASE_AUTH_SECRET_KEY` is a dedicated secret key set in Coolify. Accounts are created by an admin (sign-up is off); the dashboard form requires a password, which the student never needs.
- Local testing: `supabase start`, then e2e with `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and `MAILPIT_URL` from `supabase status -o env`. The reauthentication test ages sessions through `docker exec` on the database container (`SUPABASE_DB_CONTAINER`, default `supabase_db_movimiento-sano`). Without `SUPABASE_SECRET_KEY` the auth e2e tests are skipped. CI runs them: the e2e job installs the Supabase CLI (same version as local), runs `supabase start` without unused services and exports the same variables from `supabase status -o json`.

## 4. Data model

Postgres, all tables with `id uuid pk`, `created_at`, `updated_at`. Content tables are coach-editable; log tables are student-owned.

### 4.1 Content

| Table | Key columns |
| --- | --- |
| `programs` | `slug`, `title`, `duration_weeks`, `is_published`, `months_per_period` (1–12, default 2: blocks sold per period), `weeks_per_block` (4 by default, or 8: how many weeks every block lasts; it cannot shrink below stored weeks or past a mapped routine, `odd/tasks/e24-block-length.md`), `description_md` (public description, up to 4000 characters, shown in the storefront to students who have not bought the program, `odd/tasks/e27-strength-launch.md` S2), `access_from` (date, optional: "Acceso a partir del", a Mexico City calendar day; purchases made before it start on it, later ones on the payment day; null = payment day, `odd/tasks/e27-strength-launch.md` S4), `access_mode` (`months` by default: purchases end after the offer's `access_months`; `progress`: purchases have no `ends_on`, see "Access by progress" below, `odd/tasks/e27-strength-launch.md` S7) |
| `program_offers` | `program_id`, `title`, `periods` (N periods, or null = the whole program; one offer per count and program), `price_mxn`, `promo_price_mxn` + `promo_until` (optional launch price, both or neither, below `price_mxn`, valid through `promo_until` inclusive in Mexico City time; `offer_price(offer)` is the one rule for the price in force and is what the storefront, card checkout and `request_transfer` use, `odd/tasks/e27-strength-launch.md` S5), `access_months` (1–60), `is_active`; an offer never sells more than 12 blocks. Students read active offers of published programs (`odd/tasks/e2-sale-periods.md`, `odd/tasks/e3-payments.md`) |
| `blocks` | `program_id`, `position` (1–12), `title`, `quote`, `goal_md`, `guidelines_md`, `rpe_min`, `rpe_max`, `rir_target`, `progression_rule` (enum, see §6) |
| `weeks` | `block_id`, `position` (1 to the program's `weeks_per_block`), `focus_md` (e.g. "Week 3: add 2–5% load"), `is_published` (default true: a student reads the days of a block week only while it is published; a week with no row is open, `odd/tasks/e27-strength-launch.md` S6) |
| `workout_templates` | `program_id`, `environment` (`gym`, `home`), `level` (`basic`, `intermediate`, `advanced`; null: every level, "Todos los niveles" in the CMS), `title`, `cover_weeks` (e.g. 8), `progression_md` (how it progresses week by week, optional), `is_published` (default true: a student reads no day of an unpublished version, `odd/tasks/e27-strength-launch.md` S6) |
| `workout_days` | `workout_template_id`, `week_from`, `week_to`, `day_index` (1–5), `title` (e.g. "Lower body — glutes & hamstrings"), `video_id` |
| `exercises` | `name`, `demo_video_id`, `cues_md`, `muscle_groups text[]`, `equipment text[]` |
| `day_exercises` | `workout_day_id`, `position`, `exercise_id`, `alternative_exercise_id` (optional, "con barra o en máquina"), `superset_group`, `sets_scheme jsonb` (groups of `count` sets with one target: `reps` (a number or `"max"`), `seconds` or `minutes`, an optional range end `<target>_max` and `load_hint`; e.g. `[{"reps":15,"count":1,"load_hint":"50%"},{"reps":10,"reps_max":15,"count":3},{"seconds":30,"count":3},{"minutes":20,"count":1}]`), `rest_seconds` and `rest_seconds_max` (a range, 2 to 5 minutes; in a superset each row's rest is the one after that exercise), `tempo`, `intensity_type` (`rpe`, `rir`, `pct_rm`), `intensity_value` and `intensity_value_max` (a range, RPE 9-10), an optional second intensity on another scale `second_intensity_type`, `second_intensity_value`, `second_intensity_value_max` (shown after the first: "RIR 2 / RPE 7-8"; the block RPE warning reads the RPE from either), `per_side` (`side`, `leg`, `arm`: the sets count per side, per leg or per arm, shown after them: "10×3 por pierna"), `goal_tag` (`strength`, `hypertrophy`), `requires_review bool`, `notes_md` |
| `block_templates` | `block_id`, `workout_template_id`, `week_offset` — maps each block to the routine weeks it uses (8-week routine spans 2 blocks) |
| `videos` | `provider` (`bunny`, `youtube`, `loom`), `provider_id`, `library_id`, `title`, `duration_seconds` |
| `library_items` | `video_id`, `level`, `body_zones text[]`, `conditions text[]`, `when_to_use_md`; no category and no position of its own (they live in the link table) |
| `library_categories` | `name` (unique ignoring case and surrounding spaces), `position`; coach-managed, seeded with "Hipopresivos", "Movilidad articular", "Faja abdominal y suelo pélvico", "Terapéuticos" |
| `library_item_categories` | `library_item_id`, `category_id` (restrict: a category with videos cannot be deleted), `position` in that category; an item belongs to one or more categories |
| `exercise_library_categories` | `exercise_id`, `category_id` (restrict), `position`; a catalog exercise with a demo video can show in any number of categories |

Access by progress (`odd/tasks/e27-strength-launch.md` S7, `supabase/migrations/20261221160000_access_by_progress.sql`): a program with `access_mode = 'progress'` is sold with no `ends_on` (`grant_payment`; the `access_from` start rule is unchanged). An enrollment of it is finished (`finished_on` = Mexico City day) by `advance_week` when she completes the last week of what it bought (`block_to`, or `program_block_count` for a whole-program purchase) in the "next week" step; moving on inside a bigger purchase finishes nothing, and moving into the next block she bought finishes the block she leaves. `program_position` leaves finished enrollments out of the choice (so buying the next block moves her into its first week) and falls back to the last week of the last finished one. The one rule of "may she log?" is `enrollment_can_log(enrollment, block)` (not finished and, for a progress program, the block is one the enrollment bought: no repeating): the write policies of `workout_sessions` (so also the diary), `set_logs` and `check_ins` ask it. A session's `block_position` and `week` must be ones its routine day belongs to (`session_day_in_block`, `20261221170000_session_day_in_block.sql`, same mapping as `workout_day_unlocked`), so a client cannot file a day of a finished block under an open block's number. Habits are per student, so `habit_checks` ask `student_can_log(student)`: she writes while one of her active enrollments is open, or while she has no finished one. Reads are unchanged (RLS keeps routines, videos, history and progress). Staff `set_program_position` stays staff-only. Programs sold by months never finish, so every rule answers as before. The app only reflects it: Today shows the routine without inputs and "Terminaste el bloque N." / "Terminaste <programa>." with "Puedes consultar tus rutinas y tu progreso." (plus "Comprar el siguiente bloque" when blocks are left); `/app/siguiente-semana` offers "Terminar lo que compraste" on that last week; habits are read-only; a queued write refused for good (RLS 42501) is dropped from the phone's queue with a message. The CMS program form has "Duración del acceso" and the storefront says "Acceso por avance: entrena a tu ritmo; al terminar conservas tus rutinas para consultarlas." instead of the months.

Gradual publishing (`odd/tasks/e27-strength-launch.md` S6): the gate is in the RLS helpers, not in the app. `workout_day_unlocked` (days, exercises and, through `video_readable`, day videos) needs a published routine version and a published block week that the day covers (block week w is routine week `week_offset + w`); `workout_template_unlocked` needs a published version; the `weeks` policy shows students published weeks only. Staff policies are separate and read everything. The app words the state: `program_week_published(program, block_position, week)`, `block_unpublished_versions(block)` and `program_unpublished_weeks(program)` (security definer, authenticated) tell Today, the next-week screen and progress what is not published. `advance_week` raises `week_not_open:<n>` (errcode P0001) instead of moving her into an unpublished week; the screen says "La semana N se abre pronto." (N = week in the block), and so does Today when her current week is not published. If her onboarding environment's version is unpublished, Today shows the published one with "La versión de gimnasio todavía no está publicada. Mientras tanto puedes entrenar la versión en casa." (never a silent fallback) and lists only published versions in the switch; with no published version the week is "se abre pronto". Progress does not count the days of unpublished weeks. The CMS has a "Publicada" checkbox per week (block page) and per routine version.

Storefront preview (`odd/tasks/e27-strength-launch.md` S3, S6): `storefront_program_preview()` also returns `week_published`; day names come only from published versions and published weeks, and an unpublished week returns one row with no day and `week_published` false (the storefront shows "Próximamente"). `storefront_programs()` also returns `weeks_per_block`, so every offer says how many weeks a block includes and how many in total (`*_storefront_weeks_per_block.sql`); the locked breakdown opens with a summary line (blocks, weeks per block, days per week), the first block starts open and an unpublished week reads "Semana N · Próximamente".

Storefront preview (`odd/tasks/e27-strength-launch.md` S3): students read no blocks, weeks or days of a program they have not bought (RLS). `storefront_program_preview()` (security definer, authenticated only) returns, for published programs with an active offer, only names: each block's position, title, goal and weeks, and each day's `day_index` and title per week. Block week w is routine week `week_offset + w` of every routine mapped to the block, and a day shows on a week its `week_from..week_to` covers; when routine versions (home, gym, levels) name the same day differently, the alphabetically first title is returned, so each day appears once. Exercises, sets, videos and guidelines are never returned. `storefront_programs()` also returns `description_md`. Pre-sale (S4): `grant_payment` (card and transfer; memberships are not touched) starts the enrollment on `greatest(access_today(), coalesce(programs.access_from, access_today()))` and `ends_on` counts from that start; RLS (`active_enrollments`) opens nothing until `starts_on`. `storefront_programs()` also returns `access_from`; the storefront shows "Acceso a partir del <weekday day de month de year>" while it is ahead, and "Tu compra empieza el …" to a buyer who waits (she reads her own enrollment row); Today shows "Tu programa empieza el …" and nothing to train; the card success page, the transfer page and the transfer email say when the program starts instead of promising immediate access.

### 4.2 Users and access

| Table | Key columns |
| --- | --- |
| `profiles` | `user_id` (auth.users), `role` (`student`, `coach`, `admin`), `display_name`, `timezone` |
| `onboarding_answers` | `user_id` (one row per student, written once after her first purchase), `goal` (`strength`, `muscle_gain`, `fat_loss`, `recomposition`), `environment`, `level`, `postpartum_status` (`no`, `under_6_months`, `over_6_months`), `conditions text[]` (library condition tags), `legal_version`, `health_disclaimer_accepted_at`, `privacy_accepted_at` (`odd/tasks/e4-onboarding.md`) |
| `enrollments` | `user_id`, `program_id`, `status` (`pending`, `active`, `paused`, `expired`, `refunded`), `starts_on`, `ends_on`, `source` (`stripe`, `manual`, `transfer`), `stripe_ref`, `block_from`/`block_to` (null = whole program), `finished_on` (date; set by `advance_week` only, never by a student: logging is closed for the enrollment from then on, `odd/tasks/e27-strength-launch.md` S7) |
| `membership_plans`, `membership_plan_programs`, `membership_prices` | Plans, the programs each includes, a price per plan, period (`monthly`, `bimonthly`, `annual`) and payment type (`card`, `transfer`, `card_recurring`) |
| `memberships` | One paid stretch of a plan (`starts_on`..`ends_on`); a subscription keeps one row (`stripe_subscription_id`, `auto_renew`) and moves `ends_on` at each paid invoice |
| `membership_payments` | Prepaid card sessions, subscription invoices and membership transfers (`provider_ref` unique) |
| `payments` | `user_id`, `email` (guest checkout buyer email, null for a signed-in purchase; index on `lower(email)`), `program_id`, `offer_id`, copy of the offer's `offer_periods` and `access_months`, `provider` (`stripe`, `transfer`), `provider_session_id unique` (Checkout session id or transfer reference `MS-XXXXXXXX`), `amount_mxn`, `status` (`pending`, `paid`, `failed`, `unfulfilled`), `enrollment_id` |
| `payment_settings` | one row: `transfer_enabled`, `clabe` (18 digits), `bank`, `recipient` (admin-configured) |

### 4.3 Logs

| Table | Key columns |
| --- | --- |
| `workout_sessions` | `user_id`, `enrollment_id`, `workout_day_id`, `block_position` (1-12), `week` (week in the block, 1 to the program's `weeks_per_block`), `day_index` (taken from the routine day by a trigger), `started_at`, `completed_at` (null while open; finishing marks the day completed), `client_id uuid unique` (offline idempotency); one open session per enrollment, day, block and week (`odd/tasks/e5-workout-session.md`); diary (`odd/tasks/e14-wix-parity.md` S3): `feeling`, `to_improve` (≤1000 chars), `session_rpe` (1-10), written by the student on her own sessions, read by staff at `/admin/diario` |
| `set_logs` | `session_id`, `day_exercise_id`, `set_index` (>= 1; unique per session and exercise), `weight_kg numeric(6,2)`, `reps int`, `duration_s int`, `rpe numeric(3,1)` (1-10), `client_id uuid unique`, `logged_at` (stamped by the database on every write) |
| `check_ins` | `user_id`, `enrollment_id`, `scope` (`week`, `month`), `block_position`, `week`, `fatigue` (1–10), `progressed bool`, `pain bool`, `pain_zones text[]`, `notes` |
| `alerts` | `user_id`, `kind` (`pain_reported`, `high_fatigue_streak`, `inactive`), `payload jsonb`, `status` (`open`, `acknowledged`, `resolved`), `resolved_by` |
| `program_welcome_reads` | When a student last opened a program's welcome (`odd/tasks/e23-welcome-unread.md` S3): `user_id`, `program_id` (primary key together), `seen_at` (always the server time, set by a trigger). RLS: she reads, inserts and updates only her own rows, and only for a program she is actively enrolled in; no deletes. Compared with `programs.welcome_updated_at` (stamped by triggers when the welcome text, video or equipment changes) to show "Nuevo" or "Actualizado" on Today. |
| `habits`, `habit_checks` | Weekly habits (`odd/tasks/e14-wix-parity.md` S4): `habits` (`title` 1-80, `position`, `is_active`; seeded with the five bitácora habits; staff add, rename and hide them at `/admin/habitos`, never delete); `habit_checks` (`user_id`, `habit_id`, `day`; primary key on the three). A student checks or unchecks only her own habits on Monday of the current week up to today (`habit_day_open(day)`, Mexico City); staff read every check |
| `technique_review_settings`, `technique_reviews` | Paid technique reviews (`odd/tasks/e15-technique-review.md`): one settings row (`price_mxn` ≥ 10, `is_active`, edited by staff at `/admin/revisiones`); one review per paid card checkout (`provider_session_id` unique, `price_cents`, `status` `awaiting_upload` → `submitted` → `answered`, `exercise`, `note`, `video_provider_id`/`video_library_id` in the private Bunny review library, `submitted_at`, `due_at` = 3 business days later in Mexico City, `answer` ≤4000, `answered_at`, `answered_by`, `video_deleted_at`). Students read only their own; payments, uploads and retention go through service-only definer functions; staff answer with `answer_technique_review()` |

### 4.4 Row Level Security

- Content tables: `select` for users with an active enrollment in the program; unlocks enforced by a `block_unlocked(user_id, block_id)` SQL function (see §5.2). Write access only for `coach` and `admin`.
- Log tables (`workout_sessions`, `set_logs`, `supabase/migrations/*_workout_logs.sql`): students `select/insert/update` their own rows (sets through their own session), never delete; staff `select` all. A student opens a session only for her own enrollment and a day she has unlocked (`workout_day_unlocked`), and a set only for an exercise of its session's day. Owner, enrollment, day, client id, session, exercise and set number never change (triggers); writes are upserts on `client_id`, and an upsert on another user's client id is refused by RLS. Tests: `supabase/tests/workout-logs.test.sql`.
- `payments`: students read their own (transfer page, card result); staff read all; students and staff write only through SQL functions (`request_transfer`, `confirm_transfer`, `reject_transfer`); the webhook writes with the service role (`record_checkout`). `payment_settings`: every signed-in user reads it, staff update it; the app shows the bank details only while transfers are enabled. `alerts`: coach/admin only.
- `onboarding_answers`: a student inserts her own row once and reads it; staff read all; no update or delete through the API; the acceptance stamps are set by the database (`odd/tasks/e4-onboarding.md`).
- RLS tests are mandatory in CI (pgTAP or Supabase test helpers).
- Roles (`supabase/migrations/*_profiles_and_roles.sql`): every auth user gets a `profiles` row (trigger on `auth.users`, role `student`, display name from sign-up metadata cut to 80 characters, time zone `America/Mexico_City`). Display names are trimmed on every write (spaces, tabs, line breaks and Unicode spaces at both ends, with `normalize_display_name()`) and a blank one is stored as null (`*_profiles_trim_display_name.sql`, `*_profiles_trim_unicode_spaces.sql`). Policies read the role with `has_role(role)` (security definer, reads `profiles`), so a role change applies on the next request; there is no role claim in the JWT. Users read their own profile and update only `display_name` and `timezone` (column grants); coach and admin read every profile; only an admin changes roles, with `set_role(user_id, role)`, which refuses to remove the last admin (it locks the admin rows, so two admins stepping down at once cannot both succeed). No anonymous access. Tests: `supabase/tests/*.test.sql`, run by `supabase test db` in CI; the lock is proved in CI by `supabase/tests/last-admin-lock.sh` (two psql sessions).
- Content and enrollments (`supabase/migrations/*_content_and_enrollments.sql`): an enrollment grants access when its status is `active`, today (always `America/Mexico_City`, never the student-editable `profiles.timezone`) is between `starts_on` and `ends_on` (open end allowed) and the program is published. Students read programs; routines only when an unlocked block of theirs uses them; blocks, weeks and block-routine mappings up to her current block in the program (§5.2, `program_position`), checked by `block_unlocked(user_id, block_id)`; routine days and their exercises only when an unlocked block maps to their weeks (`block_templates.week_offset + 1..4`); exercises and library items with any active enrollment; videos only of unlocked days, exercise demos and the library; their own enrollments, read only. Coach and admin read and write every content table and enrollment. A student asking `block_unlocked` about someone else gets false. Positions (`blocks`, `weeks`, `day_exercises`) are unique per parent but checked at commit, so the CMS can swap them in one transaction. Payments (E3, `*_payments.sql`, `*_transfer_payments.sql`, `odd/tasks/e3-payments.md`): students read their own payments, staff read all; only the service role records Stripe checkouts (`record_checkout`, `fail_checkout`, `grant_payment`); a signed-in student requests a transfer (`request_transfer`) and only staff confirm or reject it; `payment_settings` is readable by signed-in users and updatable by staff; offers never sell more than 12 blocks (triggers). `storefront_programs()` gives a signed-in student the title and months per period of published programs on sale; `find_user_by_email` and `user_emails` are staff only. Tests: `supabase/tests/payments.test.sql`, `payments-transfer.test.sql`, `storefront.test.sql`, `staff-user-lookup.test.sql`. The CMS reorders blocks with `set_block_order(program, ordered)` (staff only; the list must name every block of the program once; renumbers 1..n atomically). A block maps only to a routine of its own program, and a mapped block or routine cannot move to another program (triggers, `*_content_routine_mapping.sql`). Library categories (`*_library_categories.sql`): positions are per link: a new `library_item_categories` or `exercise_library_categories` row goes last in its category (trigger), and the CMS renumbers with `set_library_category_order(ordered)`, `set_library_order(category, ordered)` and `set_library_exercise_order(category, ordered)` (staff only; every row once; a per-category transaction lock serializes them with inserts); students with an active enrollment read the three tables. Day exercises follow the same rule per day: a new one goes last in its day and the CMS renumbers a day with `set_day_exercise_order(day, ordered)` (`*_content_day_exercise_order.sql`); the CMS writes `sets_scheme` groups as in §4.1 and warns, without refusing the save, when an RPE prescription falls outside the RPE range of a block that uses the day (`odd/tasks/e2-routine-standard.md` S5). Routine standard (`*_content_routine_standard.sql`): intensity and rest ranges (each end above its start), an alternative exercise (never the exercise itself; deleting it from the catalog leaves the row without it), the routine's progression text. Sale periods (`*_content_sale_periods.sql`, `odd/tasks/e2-sale-periods.md`): `programs.months_per_period` (default 2); `program_offers` (N consecutive periods or the whole program, price in MXN, access months, on sale; signed-in users read active offers of published programs); an enrollment may hold a block range (`block_from`, `block_to`; null = whole program) and its drip counts from the first block bought; `program_outline(program)` gives an enrolled student the period, number and title of every block with purchased/unlocked flags; `next_purchasable_block(program)` says where her next purchase starts (purchases go in order). Locked content (`*_content_locked_periods.sql`): routines and day videos follow the unlocked blocks. Tests: `supabase/tests/content.test.sql`, `supabase/tests/content-order.test.sql`, `supabase/tests/content-routines.test.sql`, `supabase/tests/content-library.test.sql`, `supabase/tests/content-day-exercises.test.sql`, `supabase/tests/content-periods.test.sql`, `supabase/tests/content-routine-standard.test.sql`.
- First admin of a project: `set_role` needs an admin, so the first one is set once as `postgres` (SQL editor or `psql`): `update public.profiles set role = 'admin' where user_id = (select id from auth.users where email = '…');`. Later role changes go through `set_role`.
- App: `/admin` needs a session (proxy) and a staff role, checked in each page with `requireStaff()` (`src/features/profiles`), inside `Suspense`, so students are redirected to `/app` without receiving the panel.

## 5. Key flows

### 5.1 Purchase → access

1. The student signs in first (no guest checkout) and picks an offer of a program on `/app/compra` (`program_offers`: N periods or the whole program, price, access months). Premium technique review (Phase 2) = separate Stripe subscription product, requires an active annual enrollment.
2. Card: Stripe Checkout (cards only, MXN, priced from the offer on the server; metadata carries the buyer, the offer, the quoted price and `source = guia-anual`). The webhook `checkout.session.completed` is a Next.js route handler (`src/app/api/stripe/webhook/route.ts`): it verifies the signature, checks the paid amount against the quoted price, and calls `record_checkout`, idempotent per session id, which grants her next block range (`next_block_for`) active from today for the offer's access months.
3. Bank transfer: `request_transfer(offer)` creates a pending payment with a reference for the transfer concept; the student sees the CLABE, bank and recipient (admin-configured, shown only while transfers are enabled). The admin marks it received (`confirm_transfer`, same grant as a card) or rejected (`reject_transfer`) on `/admin/pagos`. A pending transfer grants nothing.
4. Manual grant from admin (`source = manual`) for in-clinic patients and comps on `/admin/inscripciones` (student by email; whole program or block range; status and end date editable; the student's block and week set with "Mover a bloque y semana", §5.2).
5. A paid payment with nothing left to buy is `unfulfilled`; staff refund it (listed as "Por reembolsar"). Purchases continue after the last block bought, expired ones included (no restart at block 1).

### 5.1b Memberships (E18)

Memberships are hidden unless the server env var `MEMBERSHIPS_ENABLED` is `true` (`src/shared/infrastructure/memberships-enabled.ts`); see `docs/operations/memberships.md` section 0.

Operations guide: `docs/operations/memberships.md`. Spec: `odd/tasks/e18-membership.md`.

1. The storefront lists the plans on sale with their prices per period and payment type (program titles through `membership_plan_programs_on_sale()`).
2. Prepaid card: Stripe Checkout `mode: payment` tagged `kind=membership` (price read from `membership_prices` on the server); the webhook `checkout.session.completed` calls `record_membership_checkout()`, idempotent per session. Transfer: `request_membership_transfer()` leaves a pending payment with its reference; staff confirm or reject it in Pagos. Both grant through `grant_membership_payment()`: from today, or the day after the same plan's current membership ends.
3. Subscription: Stripe Checkout `mode: subscription` (inline recurring `price_data`, `subscription_data.metadata` tagged `kind=membership_subscription`). Each `invoice.paid` calls `record_subscription_invoice()`, idempotent per invoice, which creates the membership or moves its end to the paid period end; `customer.subscription.updated` / `deleted` set `auto_renew`. The student turns auto-renewal off in her account (`cancel_at_period_end`) and keeps access until the end date; a failed renewal extends nothing.
4. Access: in Mis programas (`/app/programas`, `my_membership_programs()`), starting a program (`start_membership_program()`) creates an ordinary enrollment (`source = membership`, `membership_id`) that ends with her memberships, so every access rule (RLS, drip, Today, progress, alerts) applies unchanged. Each new membership extends her started programs of that plan (`apply_membership()`); after a lapse their start moves forward by the days without a membership; she resumes where she was because her block and week are stored (§5.2). Today follows the program she chose last (`enrollments.selected_at`), else the latest started. Membership enrollments are never counted as purchases (`next_block_for`).

### 5.1c Guest checkout of the launch (2026-12-21)

Launch sale (`odd/tasks/app-launch-sale.md`, S2-S3, S5-S6): the landing `lauravizcaya.com/lanzamiento` (Astro project, outside this repo) sells the app to visitors with no account, mirroring the in-app storefront cards, and the payment endpoints are served under the landing domain through an nginx proxy to this app:

1. Card: the public route `POST /api/checkout/guest` (no session needed; the proxy only protects `/app` and `/admin`) takes `plan` (`block` | `full`) and, since T6, an optional `email` — the landing card form no longer asks for it and Stripe Checkout collects it on the payment page, like in the app (an email sent by older forms is still accepted and used). The route rate-limits per visitor IP (in-memory fixed window; `X-Client-IP`, which the landing nginx proxy sets from `$remote_addr`, but only when the last `X-Forwarded-For` entry is a landing proxy listed in `LANDING_PROXY_IPS` — otherwise a caller-supplied header is ignored — else the last `X-Forwarded-For` entry, like the sign-up limit), resolves the active offer of the launch program (`sistema-fuerza-progresiva`; one period for a block, `periods is null` for the whole program) with the service role client — `offer_price` (the launch promo in force) is revoked for visitors — and opens a Stripe Checkout `mode: payment` (cards only, MXN) priced from the database. The session metadata is `{ source: "guia-anual", offer_id, price_cents }` plus `buyer_email` and `customer_email` only when the form carried an email, and never `user_id`/`client_reference_id`: the buyer's email is her identity until she creates her account. Success goes to `<LANDING_URL>/lanzamiento/gracias`, cancel back to `<LANDING_URL>/lanzamiento?pago=cancelado` (`LANDING_URL`, default `https://www.lauravizcaya.com`). A form post is answered 303 to Stripe (validation errors 303 back to the landing with `?error=correo|plan|no_disponible|intentos`); a client with `Accept: application/json` gets `{ url }` (or a 4xx `{ error }`).
2. The webhook (same endpoint as §5.1) accepts the guest session shape (our source, an `offer_id`, no user and no reference, and not a membership/review kind; sessions of other integrations are still rejected, and the paid amount must still be the quoted price). The buyer email is `metadata.buyer_email`, else what Stripe collected (`customer_details.email`, else `customer_email`). It calls `record_guest_checkout(session, email, offer, amount, paid)` (service role only): one payment row with `user_id = null`, `payments.email` trimmed and lowercased, a copy of the offer, and `status = 'paid'` — never an enrollment, so a payment can never be granted without a user or to the wrong one. Idempotent per session id; a paid replay of a row still `pending` with no user promotes it to `paid` (so a delayed paid session is never stranded, R3-001). When no email can be determined it records nothing, logs and answers `{ received: true, outcome: "unclaimable" }` (a paid row nobody could claim is never created silently; staff refund it). It then emails her the steps through Resend (`Idempotency-Key: guest-purchase/<session_id>`; skipped, logged, without `RESEND_API_KEY`; a send failure never fails the webhook): thanks with the offer/program title and the amount, the program's `access_from` while it is ahead ("Tu acceso empieza el …"), create the account at `<APP_URL>/registro` with the same email, install the PWA (Android Chrome: menú → Instalar app; iOS Safari: Compartir → Agregar a pantalla de inicio) and sign in with the same email.
3. Guest transfer (T6): the public route `POST /api/checkout/guest/transfer` takes `email` (required, validated) and `plan` (`block` | `full`), with the same per-IP rate limit as the card route (`X-Client-IP` from the landing proxy only when the last `X-Forwarded-For` entry is a proxy listed in `LANDING_PROXY_IPS`, else the last `X-Forwarded-For` entry, so the shared proxy address never becomes one bucket for every visitor and a direct caller cannot spoof the header). It resolves the launch offer with the service client and calls `request_guest_transfer(offer, email)` (service role only): transfers enabled (55000 otherwise), the offer on sale in a published program (P0002), a non-empty trimmed lowercased email (22023), and one pending payment per (email, offer) — a repeated request returns it, even after the claim linked that pending row to her account (R4-001); the payment carries `user_id = null`, the email, provider `transfer`, a `MS-XXXXXXXX` reference, and the `offer_price` in force. It then emails her the bank details through Resend (new `createResendGuestTransferMailer`, subject `Datos para tu transferencia (<reference>)`, `Idempotency-Key: guest-transfer-instructions/<reference>`; skipped+logged without `RESEND_API_KEY`; a send failure never fails the response): CLABE/Banco/Destinatario/Concepto/Monto, the app's pre-confirmation note while `access_from` is ahead, the link to `<LANDING_URL>/lanzamiento/transferencia?ref=<reference>` (the landing page reads the details from `GET /api/checkout/guest-transfer?reference=` — reference-validated, service client, no PII; 404 unknown reference, 503 while the details are unavailable) and the step to create her app account with the same email. Answers: form post → 303 to the instructions page; JSON → `{ reference }`; validation errors 303 back to `<LANDING_URL>/lanzamiento?error=correo|plan|no_disponible|intentos` (4xx `{ error }` for JSON).
4. Account linking (T3, T6): after a successful login code, magic-link confirmation or password sign-in, the app calls `claim_guest_payments()` with the user's session client (a failure is logged and never blocks the login). The RPC (authenticated + service role) takes her account email from `auth.users` and, for every payment with `user_id = null`, provider `stripe` or `transfer`, no enrollment and `lower(trim(email)) = lower(trim(account_email))`, read in a deterministic order (`created_at, id`): a `paid` payment is handed to her account and returned to pending, then granted through `grant_payment` — the next block range or the whole program, started on `access_from` while ahead; a `pending` transfer only changes hands (staff confirmation grants it later; nothing is granted for a pending transfer before confirmation). A `pending` stripe row is never claimed (R3-001): it waits for the paid replay that promotes it and is claimed on the next sign-in. Idempotent: nothing is claimed twice and nothing on an email mismatch.
5. Staff confirmation (T6): `confirm_transfer(payment)` (staff only, same signature) marks a guest transfer (`user_id = null`) as `paid` without granting — there is no account yet — and keeps granting an owned one through `grant_payment` as before; after she claims, confirming a linked pending transfer creates her enrollment. `/admin/pagos` shows the guest `payments.email` of every userless payment as "<email> (Invitada sin cuenta)" (a pending transfer used to lose its email), and its confirm/reject buttons work for guest rows.

### 5.2 Block and week unlock

Weeks open by completion, not by the calendar (`odd/tasks/e21-week-by-completion.md`, migration `*_week_by_completion.sql`). Each student's place in each program is stored in `program_positions` (block, week 1 to the program's `weeks_per_block`; per student and program, not per enrollment, so buying the next block, which creates another enrollment, never moves her). `program_position(user, program)` gives her stored block when an active enrollment bought it, else week 1 of the first bought block after it (no row yet: a new student starts at her first bought block), else week 4 of the last bought block before it; plus the enrollment holding that block (her sessions and check-ins go there). Block N is readable when an active enrollment bought it and `N <= ` her current block (`block_unlocked`), so finished blocks stay readable. She moves with the "next week" button on Today (`/app/siguiente-semana`, `advance_week(program, from_block, from_week, missing_days, reason)`): never by itself, even with every day done; week 4 moves to week 1 of the next block only when she bought it; a press for a week she already left changes nothing. Moving with days not completed asks an optional reason; `week_advances` keeps every move with the skipped days and the reason for the coach. The coach places her on any bought block and week of an enrollment valid today (`set_program_position`, staff only) on `/admin/inscripciones`, where her latest moves are listed; the dashboard reads every position in one call (`program_positions_of`). The release stored each student's calendar position as her starting position (enrollments valid today only); the calendar drip (`unlock_offset`, `enrollment_current_block`, `enrollment_position`) and that one-time backfill were then dropped (`*_drop_calendar_drip.sql`). Computed in SQL so RLS and UI agree; TypeScript reads it with the RPC, it never computes it.

### 5.3 Today screen

Resolves: enrollment → current block/week → `block_templates` → `workout_days` of every routine of the student's `level` or for every level (one per `environment`; one of her level wins over one for every level, `odd/tasks/routine-all-levels.md` S2) → ordered `day_exercises`. Next day = first `day_index` without a completed session this week, in any version. A "¿Qué es RPE, RIR y tempo?" dialog explains the three with the coach's examples on any day with exercises (E14 S5). When a day exists in both versions she switches between the follow-along video (`home`: home or the gym's functional area, "Rutina Casa") and the machines routine (`gym`, "Rutina Gimnasio") with `?modo=casa|maquinas`; her onboarding `environment` opens first (`odd/tasks/e14-wix-parity.md` S1). Prefill each set with the latest `set_logs` for the same `exercise_id`.

### 5.4 Offline logging

- Set logs and the finish are written to IndexedDB first (database `movimiento-sano`, store `workout-queue`) with a client-generated `client_id`, then flushed in order, one flush at a time across tabs (Web Locks), on save, on `online`, when the screen comes back and every 15 s while something waits. No Background Sync.
- Server upserts on `client_id` to make retries idempotent. Last-write-wins per set row.
- Day switch (`odd/tasks/e22-instant-day-switch.md`): Today's server render shows the day of the URL first and then streams every other day of its week in the version asked for (`readTodayWeek`, shared reads once, two days at a time so the burst of requests does not make the database gateway drop connections); once the week is on the phone, tapping another day of it shows it with no request (before that, a tap is a server navigation as before) and puts `?dia=N&modo=` in the URL (`history.pushState`), so back, forward and a direct link open the same day. Links to a day the week does not have (the other version) are server navigations, as are finishing a day, the diary and the next-week card. Once she saved something since the week loaded, a switch also refreshes the week in the background, so a day she returns to shows what she logged.
- Today offline (`odd/tasks/e20-offline-today.md`): while online, Today keeps a copy of her current week on the phone (store `today-snapshot`, database version 2, one record per user, others dropped on save): every day of the version she uses, plus the other version if she opened it this week, written from the week Today loaded when it shows her workout (no extra request) and read from `GET /app/today-snapshot?modo=` (a Route Handler, so it never holds back the Server Actions that save sets) once the sends settle (15 s, or when she leaves Today); each set or finish the server accepts is also written into the copy on the phone. Without a connection the worker serves the static page `/~hoy` for `/app`, which renders the day and version of the URL from the copy with the queue on top; set logging and finish work as online. Opened directly at `/~hoy` while online it goes to `/app`, which needs her session. Sign-out wipes the whole database (queue and copy). When a newer deploy upgrades the database from another tab, an older tab is told "Hay una versión nueva de la app. Actualiza para seguir guardando tus series." with an "Actualizar" button, and a set it cannot store shows an error instead of looking saved. The other way round, while a tab with an older app keeps the database open and blocks the upgrade, the newer tab says "La app sigue abierta en otra pestaña con una versión anterior. Ciérrala para seguir guardando tus series." and goes on once that tab closes. The week is the unit (not 7 rolling days). Weeks no longer end on a date (§5.2), so a copy saved more than 7 days ago is still shown, with the notice "Esta es tu rutina guardada el <fecha>. Conéctate para ver la de esta semana." (the `endsOn` older copies kept is ignored).
- Videos are online-only (Bunny signed URLs expire; do not cache): the copy keeps their titles and Today offline shows "Video disponible con conexión". The diary, check-in, habits and reviews are online-only.

### 5.5 Signed video embeds

- Enable Embed View Token Authentication on the Bunny Stream library.
- Server-side signer: `token = sha256_hex(securityKey + videoGuid + expiresUnix)`; embed URL `https://player.mediadelivery.net/embed/{libraryId}/{videoGuid}?token={token}&expires={expires}&preload=false` (`preload=false`: the player downloads nothing until play, checked 2026-12-15 on staging; verified 2026-12-04 against https://bunny.net/docs/stream-embed-token-authentication; implemented in `src/features/workout-session/infrastructure/bunny-embed.ts`, key `BUNNY_STREAM_EMBED_TOKEN_KEY`, unsigned while unset).
- TTL ~4 h. Signed only after the RLS-checked content query succeeds. Security key never reaches the client.
- Also enable allowed-referrer restriction to the app domain.
- YouTube/Loom demos: migrate to Bunny during content load (they are public today).

### 5.6 Check-ins and alerts

- Weekly check-in asked when she presses "next week" (skippable; with the monthly close-out every 4th week of the block: week 4, and weeks 4 and 8 of an 8-week block); `/app/check-in` stays for answering or editing it. Today shows no separate prompt (E21 S6).
- `pg_cron` job (daily) generates alerts:
  - `pain_reported`: any check-in with `pain = true`.
  - `high_fatigue_streak`: fatigue ≥ 8 for 2 consecutive weeks (threshold configurable).
  - `inactive`: no completed session for N days (default 10, configurable by coach).
- Coach notified by email digest (daily) plus admin badge.

### 5.7 Paid technique review (E15)

1. The student pays one review by card (`/app/revisiones`, Stripe Checkout tagged `kind=technique_review`, price read from `technique_review_settings`). The webhook records it through `record_technique_review_payment()` after checking the paid amount against the quoted one; an offer is never granted from a review session.
2. She uploads one video straight from the browser to the private Bunny review library over TUS, with a signed two-hour permission for one video created by the server (the library key never reaches the browser). The server then checks with Bunny that the video arrived and submits the review with `due_at` 3 business days later.
3. The coach answers in writing from the inbox at `/admin/revisiones` (closest deadline first, signed expiring player). Past the deadline the review stays owed: the student only sees "Sigue en proceso". The answer email links to the app.
4. A daily scheduled task (`/api/cron/review-videos`, `docs/operations/technique-reviews.md`) deletes each video from Bunny 30 days after the answer; the written answer stays.

## 6. Progression engine (pure domain)

Encodes the guide's rules. Pure functions, fully unit-tested, no I/O.

Inputs: block config (`rpe_min/max`, `rir_target`, `progression_rule`), the exercise's prescription, the last 2 sessions of `set_logs` for that exercise, the latest weekly fatigue.

Rules (from the PDF):

| Rule id | Source text (paraphrased) | Behavior |
| --- | --- | --- |
| `single_variable` | "Elige una sola variable, no todas a la vez" | Suggest exactly one of: +reps, +load, tempo/control, +set |
| `fatigue_gate` | Blocks 4, 7, 8: "si la fatiga supera 8/10, no progreses" (block 10: 9/10) | If last fatigue > threshold → suggest `hold` |
| `technique_first` | Block 1–2: keep weight while learning | Weeks 1–2 of block 1 → `hold` unless all sets completed at top of rep range |
| `weekly_wave` | Block 3: W1 control, W2 +1–2 reps, W3 +2–5% load, W4 consolidate (an 8-week block repeats it: weeks 5–8 as 1–4; `technique_first` too) | Week-indexed suggestion |
| `load_priority` | Blocks 6–10: progress by load in 6–12 rep ranges | If all sets hit top of range → +2–5% load (rounded to available plate step, default 1 kg / 2.5 kg) |
| `volume_priority` | Block 5: +1 set or +2 reps | Prefer volume over load |
| `deload` | Blocks 11–12: maintain / reduce volume | Never suggest increases; suggest volume reduction in block 12 |

Output: `{ action: 'hold' | 'add_reps' | 'add_load' | 'add_set' | 'improve_tempo', amount?, reason }`. The reason string is shown to the student in Spanish and cites the block rule. The coach can override the rule per block in the CMS.

The engine suggests only; it never changes the prescription automatically.

## 7. Admin panel (coach)

- Content CMS: CRUD for programs, blocks, weeks, templates, days, exercises, library items. Drag-and-drop ordering. Markdown editor for copy. Bunny video picker (list library via Bunny API, server-side key).
- Students: table with filters (program, block, last session, open alerts); student detail with charts and logs.
- Alerts inbox: acknowledge / resolve with a note.
- Program welcome (program page, section "Bienvenida", E14 S2): welcome video (Bunny picker), welcome text (Markdown, ≤4000 chars) and "Lo que necesitas" (`program_equipment`: name ≤80, optional https product link ≤500, in order). Students with an active enrollment read it at `/app/bienvenida`. Today highlights it at the top ("Nuevo", or "Actualizado" when it changed after she opened it) until she opens it, and always links it next to the program name in its header (`odd/tasks/e23-welcome-unread.md`): opening the page records the read in `program_welcome_reads` and editing the text, video or equipment stamps `programs.welcome_updated_at` (triggers); `video_readable` also lets them play the welcome video of their program. Product links open in a new tab with `rel="noopener noreferrer sponsored"`.
- Habits (`/admin/habitos`, E14 S4): the weekly habit list students check on the Today screen.
- Session diary (`/admin/diario`, E14 S3): the latest 50 diaries students wrote after a session (how she felt, what to improve, session RPE).
- Technique reviews (`/admin/revisiones`, E15): price and on-sale switch, inbox of submitted reviews with the student's video, and the written answer (§5.7).
- Enrollments: manual grant, extend, revoke; payment history.
- Broadcast: email to a segment (program, block, inactive).
- Metrics: active students (WAU/MAU), adherence (sessions completed / prescribed), block-level drop-off funnel, revenue by month.
- Roles: `admin` (us), `coach` (Laura and staff).

## 8. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Today screen LCP < 2.5 s on mid-range Android over 4G; set log action < 100 ms perceived (optimistic, local first) |
| Offline | Full workout logging without network; sync within 30 s of reconnect |
| Accessibility | WCAG 2.2 AA; large tap targets (≥ 44 px) for in-gym use |
| Language | UI in Spanish (es-MX); code, identifiers and technical docs in English |
| Privacy | Health-related data (pain, postpartum status) is sensitive personal data under Mexican LFPDPPP: explicit consent at onboarding, privacy notice, data export and deletion on request, encryption at rest (Supabase default), least-privilege access |
| Security | RLS on every table; Stripe and Bunny secrets server-only; webhook signature verification; rate limiting on auth and upload endpoints |
| Availability | Managed services SLA; daily Postgres backups (Supabase PITR on paid plan) |
| Browser support | Last 2 versions of Safari iOS, Chrome Android, Chrome/Edge/Firefox/Safari desktop. iOS install via "Add to Home Screen" (install guide planned; not part of E4, `odd/tasks/e4-onboarding.md`) |

## 9. Content migration

1. Extract every link from both PDFs (script, done during analysis: 106 + 8 annotations) into a CSV keyed by page and table position.
2. Pull titles and durations from the Bunny API for library `79941`.
3. Transcribe the gym routine into seed JSON (`workout_templates` → `workout_days` → `day_exercises`). Manual work plus coach validation: the PDF tables are not machine-reliable.
4. Re-upload YouTube/Loom demos to Bunny.
5. Seed via idempotent script (`supabase/seed/*.ts`), reviewed by Laura in a staging environment before production. Implemented for the unambiguous content: `pnpm seed:content` (`supabase/seed/README.md`); routines and daily workout videos wait for §1.3. `pnpm seed:content --set fuerza` loads the "Sistema de Fuerza Progresiva" launch content (program, 6 blocks with only block 1 week 1 published, launch offers, week-1 home routine; `odd/tasks/e27-strength-launch.md` S9). `programs.months_per_period` counts blocks per sale period, so that program sets it to 1: an offer of one period sells one block.
6. Existing PDF buyers are not migrated (client decision 2026-11-24): they purchase a new year. Drop `migration` from `enrollments.source`.

## 10. Testing strategy

- **Domain** (progression engine, next-week position rules, check-in rules): unit tests with Vitest, TDD, table-driven from the guide's rules.
- **Application/infrastructure**: integration tests against local Supabase (RLS policies, webhooks with Stripe CLI fixtures, idempotency).
- **E2E**: Playwright on purchase → onboarding → log a workout offline → sync → coach sees alert.
- **Visual/UX**: pilot group of 10–20 students for one full block before general launch.

## 11. Delivery plan (epics)

### Phase 1 — MVP

| Epic | Scope |
| --- | --- |
| E1 Foundation | Repo, CI, Supabase project, auth, roles, design system, PWA shell |
| E2 Content model + CMS | Tables, RLS, admin CRUD, Bunny picker, seed scripts |
| E3 Enrollment & payments | Stripe Checkout (cards), webhooks, bank transfers confirmed by the admin, manual grants, drip |
| E4 Onboarding | Questionnaire, health disclaimer, privacy consent |
| E5 Workout session | Today screen, set logging, rest timer, tempo cue, offline queue |
| E6 Progression engine | Rules from §6, suggestion UI |
| E7 Check-ins & alerts | Weekly/monthly close-out, cron alerts, coach inbox, email digest |
| E8 Progress | Per-exercise charts, adherence, block completion |
| E9 Library | Catalog, filters, condition mapping; coach-managed categories (E19) |
| E10 Content migration + pilot | §9, pilot cohort, fixes |
| E11 Agentic admin | Client request (2026-12-04): the coach configures programs by chat. A layer over the existing admin use cases (agent tools), under her staff session; v1 drafts and queries; publishing, prices, transfer confirmation and manual grants need explicit confirmation; audit log. Scheduled after E4; its order relative to E5–E10 is not decided |

Status (2026-12-04): E1–E4 delivered to staging (`odd/tasks/e1-*.md`, `e2-*.md`, `e3-payments.md`, `e4-onboarding.md`). Next: E5.

### Phase 2

Technique review uploads delivered in E15 as a paid per-review purchase with a written answer (§5.7); audio feedback and subscriptions are not planned. Web push notifications (iOS 16.4+ for installed PWAs), home routines, annual renewal flow.

### Phase 3 (optional)

Harbiz-style personalized coaching (1:1 plans, coach-client messaging) replacing Traineeks; Capacitor wrapper for stores; challenges/community. Design the Phase 1 content model so 1:1 plans can reuse `exercises`, `workout_templates` and `set_logs`.

## 12. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Content inconsistencies (§1.3) | Wrong prescriptions seeded | Block seed until client resolves; staging review by Laura |
| iOS PWA limits (push only when installed, storage eviction) | Lower engagement on iOS | Install guide (planned, not in E4); email fallback; Capacitor in Phase 3 |
| Video leakage via screen recording | Content piracy | Accept; signed URLs + referrer lock stop link sharing, not recording |
| Overlap with existing Wix + Traineeks stack | Duplicate tools, confused students | Annual Guide only in Phase 1; Traineeks stays for 1:1 until Phase 3 |
| Health liability | Student injury claims | Disclaimer + consent, pain alerts to coach, engine never auto-increases load |
| Bank transfers confirmed by hand | Access delays until the admin confirms | Pending transfer page with the reference; admin pending list; email with the details (Resend, `pagos@mail.lauravizcaya.com`) |
| Single VPS shared with other workloads | Outage of app (purchases, login) if the VPS or Hostinger fails; noisy neighbors | Stateless app, offline logging, container resource limits, DR runbook (§3.5); add a second node + load balancer if needed |
| VPS not hardened (SSH open to any source) | Server compromise | §3.5 hardening checklist before production |

## 13. Open questions

Resolved 2026-11-24: pricing (one-time annual), scope (Annual Guide only), PDF buyers (no migration), technique review (monthly premium), brand (Movimiento Sano). See §2.

Resolved since (2026-12-04):

1. ~~Domain for the app and email sender~~: `staging.lauravizcaya.com`; email from `mail.lauravizcaya.com` (Resend). Production domain still open (§3.4).
2. ~~Annual price and premium monthly price~~: prices are offers the coach sets in the CMS (`program_offers`); the premium subscription is Phase 2.
3. ~~Bunny account and API access~~: library `79941`, API key provided for the CMS picker (`odd/tasks/e2-content.md` L34).
4. ~~Content issues in §1.3~~: settled in the CMS by the coach (§1.3).
