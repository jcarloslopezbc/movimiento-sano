# auth

Email login for students and coaches: one email with a magic link and a 6-digit code.

- `domain/`: input parsing (`parseEmail`, `parseLoginCode`), `safeNextPath` (same-site redirects only) and `guardRoute` (who may open `/app` and `/login`).
- `application/`: use cases over the `AuthGateway` port. Unknown emails get the same answer as known ones.
- `infrastructure/`: Supabase adapter. `signInWithOtp` never creates users (`shouldCreateUser: false`).
- `ui/`: server actions and the two-step login form.

Routes: `src/app/login`, `src/app/auth/confirm` (email link), `src/app/app` (protected). The proxy calls `guardRoute` in `src/shared/infrastructure/supabase/session.ts`.

See `docs/technical-spec.md` §3.6.
