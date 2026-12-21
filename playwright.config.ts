import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const BUNNY_MOCK_PORT = Number(process.env.BUNNY_MOCK_PORT ?? 3101);
const OPENROUTER_MOCK_PORT = Number(process.env.OPENROUTER_MOCK_PORT ?? 3102);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    // Students use the app mostly on phones.
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
  ],
  // Runs the production build; `pnpm build` must run first.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        // Bunny Stream API stand-in for the CMS video picker.
        {
          command: `BUNNY_MOCK_PORT=${BUNNY_MOCK_PORT} node e2e/bunny-mock.mjs`,
          url: `http://127.0.0.1:${BUNNY_MOCK_PORT}/health`,
          reuseExistingServer: !process.env.CI,
        },
        // OpenRouter stand-in for the coach assistant: scripted replies, no cost, no network.
        {
          command: `OPENROUTER_MOCK_PORT=${OPENROUTER_MOCK_PORT} node e2e/openrouter-mock.mjs`,
          url: `http://127.0.0.1:${OPENROUTER_MOCK_PORT}/health`,
          reuseExistingServer: !process.env.CI,
        },
        {
          command: `PORT=${PORT} node .next/standalone/server.js`,
          url: `${baseURL}/api/health`,
          reuseExistingServer: !process.env.CI,
          // Smoke tests need no real backend: without a session cookie the proxy makes no network call.
          env: {
            SUPABASE_URL: process.env.SUPABASE_URL ?? "http://127.0.0.1:54321",
            SUPABASE_PUBLISHABLE_KEY:
              process.env.SUPABASE_PUBLISHABLE_KEY ?? "e2e-placeholder-key",
            // Auth e2e also run the IP-forwarding path (local Supabase ignores the header).
            ...(process.env.SUPABASE_SECRET_KEY
              ? { SUPABASE_AUTH_SECRET_KEY: process.env.SUPABASE_SECRET_KEY, SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY }
              : {}),
            // The picker talks to the stand-in, never to the real library.
            BUNNY_STREAM_API_URL: `http://127.0.0.1:${BUNNY_MOCK_PORT}`,
            // Never email test addresses through the real Resend account (bounces hurt the domain).
            RESEND_API_KEY: "",
            BUNNY_STREAM_API_KEY: "e2e-bunny-key",
            BUNNY_STREAM_LIBRARY_ID: "79941",
            // Library covers point here; the library e2e answers these requests itself.
            BUNNY_STREAM_CDN_HOSTNAME: "vz-e2e.b-cdn.net",
            // Technique reviews upload to the stand-in's private library (odd/tasks/e15-technique-review.md).
            BUNNY_REVIEW_LIBRARY_ID: "88888",
            BUNNY_REVIEW_API_KEY: "e2e-review-key",
            BUNNY_REVIEW_TUS_URL: `http://127.0.0.1:${BUNNY_MOCK_PORT}/tusupload`,
            // Cloudflare Turnstile test keys: the widget always passes (odd/tasks/e16-turnstile.md S3).
            TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
            TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
            // Memberships are hidden unless this is "true"; the membership e2e need them on.
            MEMBERSHIPS_ENABLED: "true",
            // Scheduled-task routes (the review video retention e2e calls it with this secret).
            CRON_SECRET: "e2e-cron-secret",
            // The assistant talks to the stand-in with a dummy key, never to OpenRouter.
            OPENROUTER_BASE_URL: `http://127.0.0.1:${OPENROUTER_MOCK_PORT}`,
            OPENROUTER_API_KEY: "e2e-openrouter-key",
          },
        },
      ],
});
