import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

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
    : {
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
        },
      },
});
