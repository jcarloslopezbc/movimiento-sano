# auth

Email login for students and coaches: one email with a magic link and a 6-digit code.

- `domain/`: input parsing (`parseEmail`, `parseLoginCode`, `parseNewPassword`, `parseDisplayName`), `safeNextPath` (same-site redirects only) and `guardRoute` (who may open `/app`, `/login` and `/registro`).
- `application/`: use cases over the `AuthGateway` port. Unknown emails get the same answer as known ones, and no sooner than 500 ms (`withMinimumDuration`), so response time does not reveal accounts either.
- Sign-up (`application/sign-up.ts`): creates the account through the `AccountRegistry` port (Supabase admin API, `infrastructure/supabase-account-registry.ts`, secret key `SUPABASE_SECRET_KEY`), then sends the login code; an existing email gets the same answer. At most 5 valid sign-ups per IP and hour (`application/rate-limiter.ts`, in memory).
- `infrastructure/`: Supabase adapter, built on `createAuthServerSupabase` (forwards the student's IP when `SUPABASE_AUTH_SECRET_KEY` is set). `signInWithOtp` never creates users (`shouldCreateUser: false`).
- `ui/`: server actions and the two-step login form.

Routes: `src/app/login` (code or password), `src/app/registro` (sign-up: name and email, then the code), `src/app/auth/confirm` (email link), `src/app/app` (protected), `src/app/app/cuenta` (optional password; sessions older than 24 h confirm it with an emailed code), `src/app/admin` (session required here; role checked by `features/profiles`). The proxy calls `guardRoute` in `src/shared/infrastructure/supabase/session.ts`.

See `docs/technical-spec.md` §3.6.
