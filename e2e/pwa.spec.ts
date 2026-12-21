import { expect, test } from "@playwright/test";

type ManifestIcon = { src: string; sizes: string; type: string; purpose?: string };

test("web app manifest describes the installable app", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);

  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: "Movimiento Sano",
    short_name: "Movimiento Sano",
    lang: "es-MX",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    theme_color: "#fff8f5",
    background_color: "#fff8f5",
  });

  const icons: ManifestIcon[] = manifest.icons;
  const describe = (icon: ManifestIcon) => `${icon.sizes} ${icon.purpose ?? "any"}`;
  expect(icons.map(describe)).toEqual(
    expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]),
  );

  for (const icon of icons) {
    const iconResponse = await request.get(icon.src);
    expect(iconResponse.status(), icon.src).toBe(200);
    expect(iconResponse.headers()["content-type"], icon.src).toBe("image/png");
  }
});

test("pages link the manifest and the iOS home screen icon", async ({ page, request }) => {
  await page.goto("/");

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  const appleIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(appleIcon).toHaveCount(1);
  const href = await appleIcon.getAttribute("href");
  expect((await request.get(href!)).status()).toBe(200);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#fff8f5",
  );
});

test("service worker is served without caching", async ({ request }) => {
  const response = await request.get("/sw.js");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/javascript/);
  expect(response.headers()["cache-control"]).toMatch(/no-cache/);
});

test("the app registers a service worker for the whole site", async ({ page }) => {
  await page.goto("/");

  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.scope;
  });
  expect(new URL(scope).pathname).toBe("/");
});

// Playwright's context.setOffline does not route navigations through the service
// worker, so this checks the precondition of the offline fallback instead:
// the installed worker has already cached /~offline, Today offline (/~hoy) and the app icons.
test("installing the service worker precaches the offline page", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);

  const precached = async () =>
    page.evaluate(async () => {
      const names = await caches.keys();
      const precache = names.find((name) => name.startsWith("serwist-precache"));
      if (!precache) return [];
      const requests = await (await caches.open(precache)).keys();
      return requests.map((request) => new URL(request.url).pathname);
    });

  await expect.poll(precached).toEqual(
    expect.arrayContaining(["/~offline", "/~hoy", "/icons/icon-192.png", "/brand/mark.png"]),
  );
});

test("offline fallback page explains the missing connection", async ({ page }) => {
  await page.goto("/~offline");

  await expect(
    page.getByRole("heading", { level: 1, name: "Sin conexión" }),
  ).toBeVisible();
});
