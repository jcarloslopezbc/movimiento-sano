Objective: E16 bot protection with Cloudflare Turnstile on sign-up and login before production, plus the two flaky e2e specs.
Branch: `feat/e16-turnstile` (from `main` 28b4f4b). Delivery: ask-on-risk. Runner: vitest, Playwright (local Supabase env).

## Specs

- S1 (L1): "Turnstile before production" (E12 L9 pending item; E12 L5 advisory: "no per-IP limit or captcha on sign-up, so a script could create accounts and send codes to arbitrary addresses, and could use up the project-wide hourly email quota (blocking logins)"). Every app action that emails a code or tries a password needs a fresh Turnstile token verified on the server with Cloudflare siteverify before calling Supabase: send code, resend code, password sign-in, sign-up. Assumption: verifyOtp (entering the code) needs none, as in Supabase.
- S2 Direct API (assumption, L2): Supabase's built-in captcha (provider Turnstile) is enabled in the hosted project so calls to /otp, /token (password), /signup, /recover, /resend made straight to Supabase with the publishable key need a token; the app's own calls use the secret key (IP forwarding) and skip it. To be proven locally before relying on it.
- S3 Configuration (assumption): Turnstile is on when the server has `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (read at runtime, not at build); without them the forms work as today (local development). e2e uses Cloudflare's always-pass test keys.
- S4 Flaky specs (L1): `check-ins.spec.ts` suggested video and `coach-panel.spec.ts` inbox badge must not depend on other tests running in parallel.

## Tasks

- [x] T1 S4 flaky e2e specs — route: inline. Risk: none (tests only). Local proof limited: after many runs in the hour the local Auth email limit (429 on /auth/v1/otp) fails unrelated code logins; to be confirmed on CI (fresh stack).
- [ ] T2 S2 prove locally that the secret-key client skips Supabase's captcha and the publishable key does not — route: inline (experiment, no commit).
- [ ] T3 S1, S3 Turnstile widget on the login and sign-up forms + server-side siteverify in the auth actions + docs — route: inline. Risk: item 2 (auth).

## Log

- L1 (2026-12-09, user): "arranca con Turnstile y las pruebas inestables" (after "Activar Turnstile antes de producción" and "Arreglar las dos pruebas que fallan a veces").
- L2 (2026-12-09): research (supabase/auth source): verifyCaptcha wraps /signup, /recover, /resend, /magiclink, /otp, /token (not pkce/refresh/id_token); /verify and /admin are not wrapped; requests with admin credentials (service_role) skip captcha (middleware.go verifyCaptcha → requireAdminCredentials). Turnstile tokens are single use (Cloudflare "timeout-or-duplicate"). Test keys: site 1x00000000000000000000AA, secret 1x0000000000000000000000000000000AA (always pass). The app's auth client uses the secret key with `sb-forwarded-for` whenever there is a client IP (staging/production), so Supabase's captcha alone would not cover the app's forms: the app verifies tokens itself (S1).
- L3 (2026-12-09): T1 causes: check-ins — both tests seeded a "Tobillo" item and moved it to the top of the shared library, so in parallel one test's suggestion was the other's; now only the test that checks it seeds it. coach-panel — compared the global badge with an earlier reading while other tests add/resolve alerts; now checks this student's alert status in the database and that the badge equals the database count at the same moment; the file runs serially. Repeated local runs hit Supabase Auth's per-IP limit (429) and gave unrelated failures; measured with single full runs as in CI.
