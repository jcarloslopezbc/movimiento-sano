# E1 step 2: PWA shell, brand design system and email login

Objective: finish E1 Foundation with the installable PWA shell, the Movimiento Sano design system and Supabase email login (link + 6-digit code).
Branch: `feat/e1-pwa-auth-design` · Delivery: `ask-on-risk`, local work-unit commits, push/PR on request · Test runner: Vitest (unit), Playwright (e2e) against local Supabase.

## Specs

- S1: "sí, arranca el Paso 2". Step 2 as recorded in Engram #330: "Paso 2 (E1): PWA manifest/service worker, design system Tailwind+shadcn con marca, auth magic link Supabase."
- S2: "los colores y el diseño obtenlos de los logos de esta carpeta /home/jcarlos/Descargas/Logos MS-Laura y de como esta diseñada la pagina y las fuentes que tiene https://www.lauravizcaya.com/". Extracted tokens (Engram #332): `--brand #ff0a45`, `--brand-dark #d4003a`, `--brand-soft #ffe3ea`, `--bg #fff8f5`, `--surface #fff`, `--ink #1b1530`, `--ink-soft #4a4560`, `--line #f1e4e0`, `--radius 14px`, `--radius-lg 24px`, shadows `0 4px 20px #1b15300f` / `0 20px 50px #1b153024`; fonts Quicksand (display, 700) and Source Sans 3 (body); pill buttons; uppercase brand eyebrows; logos: light, dark background `#0A0619`, white text for dark backgrounds.
- S3: Login (accepted 2026-11-24, "muy bien"): one email carries the magic link and a 6-digit code; the installed app accepts the code. Password stays optional ("Contraseña quedaría como opción para quien la prefiera, como ya dice la spec"). Spec §3.2: "Auth (email magic link + password)".
- S4: From spec §5.1, accounts are created on purchase or manual grant, not by public sign-up. Assumption: the login form never creates users (`shouldCreateUser: false`) and does not reveal whether an email is registered.
- S5: Standing instruction (bootstrap L1): "obten siempre la documentacion mas actual y las mejores practicas mediante el mcp de context7".

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 S2 S5 | inline | done | a2a6ea6 |
| T2 | S1 S2 S5 | inline | done | see L8 |
| T3 | S1 S3 S4 S5 | inline | pending | |
| T4 | S3 S4 | inline | pending | |
| T5 | S3 | inline | blocked (needs Resend account + DNS) | |
| T6 | S1 | inline | pending | |

- T1: Design system. Brand tokens mapped to shadcn semantic tokens (light only), `next/font` Quicksand + Source Sans 3, shadcn init (Button, Input, Label, Card), logo assets in `public/brand/`, brand home page.
- T2: PWA shell. `app/manifest.ts`, icons from the logo mark (192, 512, maskable, apple-touch), Serwist via `@serwist/turbopack` (sw, route, provider), `/~offline` page, proxy matcher exclusions, e2e for manifest and service worker.
- T3: Email login. Feature `auth` (domain/application/infrastructure/ui), `/login` (email → code), `/auth/confirm` (token_hash link), protected `/app` placeholder with sign-out, proxy redirects, local email template with link + code, e2e via local Mailpit. Risk: item 2 (auth) → own commit + independent verifier.
- T4: Optional password: sign in with password, set password from `/app/cuenta`. Risk: item 2.
- T5: Staging email: Resend SMTP, email template, Site URL and redirect URLs in Supabase staging. Needs a Resend account and DNS records on lauravizcaya.com (user action).
- T6: Docs: `docs/technical-spec.md` auth/PWA/design notes, `.env.example`, README of `features/auth`.

Route evidence: tasks are sequential and share `src/app/layout.tsx` and `src/proxy.ts`; no parallel units, no writer trigger → inline. Forecast ≈1,500 authored lines (excluding lockfile), above 400: the chain strategy is asked when publishing.

## Log

- L1 (2026-11-24, user): "sí, arranca el Paso 2"
- L2 (2026-11-24, user): "los colores y el diseño obtenlos de los logos de esta carpeta /home/jcarlos/Descargas/Logos MS-Laura y de como esta diseñada la pagina y las fuentes que tiene https://www.lauravizcaya.com/"
- L3 (2026-11-24): Login analysis (Supabase docs via Context7): built-in email = 2/hour, team-only → custom SMTP required; Free plan 50k MAU; links expire in 1 h, 60 s resend window; security scanners consume links; iOS installed PWAs do not share Safari's session. User accepted link + code, password optional ("muy bien").
- L4: Docs consulted. Next 16 bundled guide `progressive-web-apps.md` (manifest.ts; sw headers `Cache-Control: no-cache` + CSP) points to Serwist Turbopack example. Serwist Turbopack: `@serwist/turbopack` + `esbuild` + `serwist`, route `app/serwist/[path]/route.ts`, `SerwistProvider swUrl="/serwist/sw.js"`. Pin 9.5.13 (2026-10-04); 9.6.0 was published today and 9.5.14/15 are under two weeks old. shadcn CLI 4.23.0 (2026-10-27), Tailwind v4 CSS-variable theming.
- L5: Local Supabase is not running (`supabase status`: no container); start it for e2e.
- L6: T1 done. shadcn init hung on an interactive prompt → manual install per shadcn docs: `components.json` (style base-nova, aliases under `@/shared/ui`), deps pinned to releases ≥2 weeks old (@base-ui/react 1.9.0, class-variance-authority 0.7.1, cn 0.5.2 (shadcn's Sept 2026 replacement for clsx+tailwind-merge), lucide-react 1.70.0, shadcn 4.23.0, tw-animate-css 1.4.0); `shadcn add button input label card`. Decision (accessibility): white on #ff0a45 is 3.9:1 (fails AA) → filled buttons use #e6003d (4.74:1), hover and red text #d4003a (5.18-5.44:1), #ff0a45 stays for logo, ring and decoration. Light theme only (site has no dark mode). Logos trimmed to `public/brand/` (logo, logo-on-dark, mark). RED: 2 new e2e failed (logo img missing, tokens). GREEN: e2e 4/4, typecheck, lint, unit 6/6. Screenshot at Pixel 7 reviewed.
- L7: T1 native review (lenses risk, readability; lineage review-5605c3ed8e0213d5): approved and acknowledged. Advisories handled: shadow tokens renamed to `--elevation-*` (self-reference, R2-001); `cn` provenance checked (repo shadcn-ui/cn, maintainer shadcn, R1-cn). Left as is: shadcn's dark: classes, small-button radii, shadcn CLI as devDependency (needed for `shadcn/tailwind.css`), user's verbatim path in S2. `/login` link resolved by T3.
- L8: T2 done. Serwist 9.5.13 via `@serwist/turbopack` (route `src/app/serwist/[path]/route.ts`, `swSrc: src/app/sw.ts`, `SerwistProvider`), `esbuild` + `@swc/core` builds allowed in `pnpm-workspace.yaml`. Revision falls back to a random id when `git` is unavailable (Docker). `next.config.ts` sends `Cache-Control: no-cache, no-store, must-revalidate` + CSP for `/serwist/*` (Next PWA guide). Manifest (es-MX, standalone, cream theme), icons from the logo mark (192, 512, maskable 512, apple-touch 180), favicon replaced, `/~offline` page, proxy skips `serwist/` and `manifest.webmanifest`. RED: 5 PWA e2e failed on the T1 build. GREEN: e2e 10/10 (offline-navigation test replaced by a precache check: Playwright `setOffline` does not route navigations through the service worker, the URL stayed unchanged), typecheck, lint, unit 6/6. Docker image builds; container serves health, manifest, sw.js, ~offline, icons (200, correct types).
