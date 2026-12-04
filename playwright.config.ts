import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const BUNNY_MOCK_PORT = Number(process.env.BUNNY_MOCK_PORT ?? 3101);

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
              ? { SUPABASE_AUTH_SECRET_KEY: process.env.SUPABASE_SECRET_KEY }
              : {}),
            // The picker talks to the stand-in, never to the real library.
            BUNNY_STREAM_API_URL: `http://127.0.0.1:${BUNNY_MOCK_PORT}`,
            // Never email test addresses through the real Resend account (bounces hurt the domain).
            RESEND_API_KEY: "",
            BUNNY_STREAM_API_KEY: "e2e-bunny-key",
            BUNNY_STREAM_LIBRARY_ID: "79941",
          },
        },
      ],
});
