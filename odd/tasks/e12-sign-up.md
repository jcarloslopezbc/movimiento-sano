Objective: E12 Self sign-up: a new visitor creates her own account from the app (name + email, emailed 6-digit code) so she can buy without the coach creating it first.
Branch: `feat/sign-up` (from `main` a720ecb). Delivery: ask-on-risk. Runner: vitest, Playwright (local Supabase env, Mailpit).

## Specs

User-approved option (L1-L2). Proposal text (es-MX), verbatim:
- S1 Flow: "En `/login`, "Crear cuenta" con nombre y correo. Llega un código de 6 dígitos, igual que el login actual, y queda con sesión iniciada para comprar."
- S2 Tradeoff accepted: "Cualquiera puede crear una cuenta, pero sin compra no ve contenido."
- S4 Limit (L6): "Límite por IP en la app: por ejemplo, 5 registros por hora por IP, en memoria del servidor" (user: "si, implementa el límite por IP"). Only valid requests count; without an IP (local) there is no limit. Turnstile before production stays a recommendation.
- S3 Landing: the home page ("en la pantalla de inicio solo aparece iniciar sesión") offers "Crear cuenta" next to "Iniciar sesión".
- Design (parent, told to the user before implementing): accounts are created server-side with the Supabase admin API (`createServiceSupabase`, `SUPABASE_SECRET_KEY`), then the existing login code is sent. Supabase public sign-up stays off (`enable_signup = false`; the e2e "the public sign-up endpoint cannot create accounts" keeps holding), so no Supabase config change is needed.
- Assumptions (not asked): the name is required (1-80 characters after trimming, stored as `display_name` through the existing profiles trigger); an email that already has an account gets the same answer as a new one and simply receives a login code (no account enumeration, like the login form); the form links the privacy notice ("/aviso-de-privacidad") and states that creating the account accepts it (the health disclaimer stays in the onboarding after purchase); the new account is created with the email marked confirmed, since only the emailed code gives a session; after the code she lands on `/app` (Today shows "Aún no tienes un programa" with the purchase link). Same minimum response time as the login (`withMinimumDuration`).
- Standing UI rules: Tailwind + `@/shared/ui/primitives`, thin routes, components in `src/features/<feature>/ui/`, light theme, WCAG 2.2 AA (44 px), es-MX copy; code/tests in English. Help text and docs (spec §auth, auth README, `.env.example`) updated.

## Tasks

- [x] T1 (S1, S2): use case `requestSignUpCode` (parse name and email; create the account unless it exists; send the login code; same answer for new and existing emails) + gateway `createAccount` over the admin API + `/registro` step in the login form ("Crear cuenta"), code step reused, unit and e2e tests. Route: inline. Risk: item 2 (auth, secret key).
- [x] T3 (S4): in-memory per-IP limiter on sign-up + message + unit and e2e tests + docs. Route: inline. Risk: item 2.
- [x] T2 (S3, docs): landing "Crear cuenta" link, login screen link to sign-up, spec §auth + README + `.env.example`. Route: inline.

Route evidence: one unit of behavior, no parallel units; parent writes inline. High-risk (item 2) → independent verifier after checks.

## Log

- L1 (2026-12-07, user): "actualmente como se registra un nuveo usuario porque en la pantalla de inicio soloo aparece inicar sesion".
- L2 (2026-12-07, user): "si, implementa la opción A" (A = "Registro con código por correo").
- L3 (2026-12-07): exploration: no account creation exists in code (spec §auth line 165 "accounts are created on purchase (§5.1) or by the coach", but §5.1 requires signing in first and nothing calls the admin API); staging accounts are made in the Supabase dashboard. Chosen design: server-side admin API, public sign-up stays off.
- L4 (2026-12-07): T1+T2 written inline. Probe on local Supabase: admin createUser twice → second answers `email_exists` (probe user deleted). RED observed: vitest (parseDisplayName, sign-up use case and registry modules missing, guard /registro), e2e 3 sign-up tests on the build without sign-up (timeouts: no "Crear cuenta"). GREEN: vitest 918, tsc, eslint, e2e auth 36/36 + smoke + PWA (after scoping one alert selector past Next's route announcer). Docs: spec §auth (self sign-up line), auth README, `.env.example` (SUPABASE_SECRET_KEY also used by sign-up). Risk: item 2 → independent verifier next.
- L5 (2026-12-07): independent verifier: S1-S3 PASS, no blockers (same answer and 500 ms floor for existing emails, display name kept, secret key server-only and never logged, no password set, public sign-up still off). Fixed with RED first: name trimming now matches normalize_display_name() (NEL, U+1680). Open advisory for the user: no per-IP limit or captcha on sign-up, so a script could create accounts and send codes to arbitrary addresses, and could use up the project-wide hourly email quota (blocking logins).
- L6 (2026-12-07, user): "si, implementa el límite por IP" (after the verifier advisory; options were per-IP limit, Turnstile, nothing).
- L7 (2026-12-07): T3 written inline. IP = `clientIpFrom` (last X-Forwarded-For, verified in staging per spec §auth). RED observed: vitest (rate limiter module missing, use case rate_limited and allowance tests), e2e "limited to 5" on the build without the limit (6th sign-up passed). GREEN: vitest 923, tsc, eslint, e2e auth + smoke 42/42.
- L8 (2026-12-07, user): "si, haz push y abre el PR". PR #74 (single PR, 3 commits, 565 changed lines incl. tests and docs; over the ~400 guide, chain split not asked before opening: offered to the user afterwards).
- L9 (2026-12-07): CI green; #74 merged into `main` (1b5966e); publish run 47991401710 (GHCR, staging migrations, Coolify) success. User tested on staging: "ya lo probé, funciona el registro". Pending: Turnstile before production.
