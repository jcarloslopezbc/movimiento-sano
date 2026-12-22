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

// Login and sign-up offer the install option below the form (decision 2026-12-21): on Android with
// the browser's install prompt ready it shows the card; otherwise a small button opens the steps of
// that browser. The code step stays quiet (covered by the domain rules + the form's step guard).
test("login and sign-up offer the install option below the form on a phone", async ({ page }) => {
  // Headless Chromium does not fire beforeinstallprompt; silence it anyway so the steps path is
  // deterministic.
  await page.addInitScript(() => {
    window.addEventListener("beforeinstallprompt", (event) => event.stopImmediatePropagation(), true);
  });

  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Enviar código" });
  const install = page.getByRole("button", { name: "Instalar app" });
  await expect(submit).toBeVisible();
  await expect(install).toBeVisible();
  // The option sits below the form's main action, never above it.
  const submitBox = (await submit.boundingBox())!;
  const installBox = (await install.boundingBox())!;
  expect(installBox.y).toBeGreaterThan(submitBox.y);

  await install.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Instala Movimiento Sano en tu teléfono");
  await expect(dialog).toContainText("Instalar aplicación");
  await dialog.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Instalar app" })).toBeVisible();

  await page.goto("/registro");
  await expect(page.getByRole("button", { name: "Crear cuenta" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Instalar app" })).toBeVisible();
});

test("Android with the install prompt ready shows the install card at login", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
    };
    event.prompt = async () => {};
    Object.defineProperty(event, "userChoice", { value: Promise.resolve({ outcome: "dismissed" }) });
    window.dispatchEvent(event);
  });

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Instala Movimiento Sano en tu teléfono");
  await expect(dialog).toContainText("Se abrirá como cualquier otra app de tu celular.");
  await dialog.getByRole("button", { name: "Instalar app" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Instalar app" })).toBeVisible();
});

// The staff panel is its own installable app (decision 2026-12-22): installing from /admin must
// open /admin, not the student /app. A distinct id and start_url make it a separate home screen app.
test("the staff panel has its own installable web app manifest", async ({ request }) => {
  const response = await request.get("/admin.webmanifest");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/manifest\+json/);

  const manifest = await response.json();
  expect(manifest).toMatchObject({
    id: "/admin",
    name: "Movimiento Sano · Panel",
    short_name: "Panel",
    lang: "es-MX",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    background_color: "#fff8f5",
    theme_color: "#fff8f5",
  });

  const icons: ManifestIcon[] = manifest.icons;
  expect(icons.map((icon) => `${icon.sizes} ${icon.purpose ?? "any"}`)).toEqual(
    expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]),
  );
  for (const icon of icons) {
    const iconResponse = await request.get(icon.src);
    expect(iconResponse.status(), icon.src).toBe(200);
  }
});

test("the admin manifest scope keeps the sign-in redirect inside the installed panel", async ({ request }) => {
  // R3-001: with scope /admin, the guard's redirect to /login?next=/admin for an expired session
  // left the installed panel's window. The broad scope covers both the login and the panel.
  const manifest = await (await request.get("/admin.webmanifest")).json();
  expect(manifest.start_url).toBe("/admin");
  const inScope = (path: string) => {
    const scope = new URL(manifest.scope, "https://app.example/");
    const target = new URL(path, "https://app.example/");
    return target.origin === scope.origin && target.pathname.startsWith(scope.pathname);
  };
  expect(inScope("/login?next=%2Fadmin")).toBe(true);
  expect(inScope("/auth/confirm?next=%2Fadmin")).toBe(true);
  expect(inScope("/admin")).toBe(true);
});

test("the student app manifest offers a shortcut to the staff panel", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.shortcuts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ url: "/admin", name: expect.stringContaining("Panel") }),
    ]),
  );
});
