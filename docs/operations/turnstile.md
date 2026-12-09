# Bot protection (Cloudflare Turnstile)

Spec: `odd/tasks/e16-turnstile.md`. Two layers:

1. **The app.** The login and sign-up forms show the Turnstile widget. Sending a code, resending it,
   signing in with a password and signing up wait for its token, and the server checks it with
   Cloudflare before calling Supabase. Entering the code needs none.
2. **Supabase.** Its own captcha (provider Turnstile) stops scripts that call the Auth API directly
   with the publishable key. The app's Auth calls use `SUPABASE_AUTH_SECRET_KEY`, which Supabase
   exempts, so a token is never checked twice.

## 1. Cloudflare: create the widget

1. Cloudflare dashboard → **Turnstile** → **Add widget**.
2. Name: "Movimiento Sano". Hostnames: the staging and production domains (`localhost` is not
   needed: local development runs without Turnstile).
3. Widget mode: **Managed**. Pre-clearance: no.
4. Copy the **Site key** and the **Secret key**.

## 2. Coolify: app environment

| Variable | Value |
| --- | --- |
| `TURNSTILE_SITE_KEY` | Site key |
| `TURNSTILE_SECRET_KEY` | Secret key |
| `SUPABASE_AUTH_SECRET_KEY` | Must already be set (secret API key, IP forwarding). Required before step 3. |

Redeploy. The widget appears on `/login` and `/registro` (they read the keys per request). Check
that you can sign in with a code and with a password.

## 3. Supabase: its own captcha

Only after step 2 works and `SUPABASE_AUTH_SECRET_KEY` is set: otherwise every login fails. The app
also falls back to the publishable key (and would then be refused) when that key is malformed (the
health check reports it) or a request has no client IP in `X-Forwarded-For` (Traefik always adds
it in staging and production).

Supabase dashboard → Authentication → **Attack Protection** (Bot and Abuse Protection) → enable
CAPTCHA protection, provider **Turnstile by Cloudflare**, and paste the same **Secret key**.

Check again that sign-in with a code and with a password still work. To check the protection, a
direct call with the publishable key must be refused:

```sh
curl -s -X POST "$SUPABASE_URL/auth/v1/otp" -H "apikey: $PUBLISHABLE_KEY" \
  -H 'content-type: application/json' -d '{"email":"nadie@example.com","create_user":false}'
# {"code":400,"error_code":"captcha_failed",...}
```

## Rollback

Turn Supabase's captcha off first, then remove the two `TURNSTILE_*` variables and redeploy.

## Local development and e2e

Local Supabase keeps its captcha off (`supabase/config.toml`). The e2e server runs with Cloudflare's
test keys (site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`), which
always pass (https://developers.cloudflare.com/turnstile/troubleshooting/testing/); the widget
loads from `challenges.cloudflare.com`, so e2e needs internet access.
