import { expect, test } from "@playwright/test";

test("health endpoint reports ok", async ({ request }) => {
  const response = await request.get("/api/health");

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok" });
});

test("home page loads all static assets", async ({ page, request }) => {
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/_next/static/") && response.status() >= 400) {
      failed.push(`${response.status()} ${response.url()}`);
    }
  });

  await page.goto("/", { waitUntil: "networkidle" });

  expect(failed).toEqual([]);
  expect((await request.get("/robots.txt")).status()).toBe(200);
});

test("home page renders the brand in Spanish", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Movimiento Sano");
  await expect(page.locator("html")).toHaveAttribute("lang", "es-MX");
  await expect(
    page.getByRole("img", { name: "Movimiento Sano by Laura Vizcaya" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The app sells several programs and a membership: no copy names a single one.
  await expect(page.getByText("Programas de entrenamiento", { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Programas de entrenamiento: fuerza, movimiento consciente y prevención de lesiones.");
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.description).toBe("Programas de entrenamiento: fuerza, movimiento consciente y prevención de lesiones.");
});

test("home page applies the Movimiento Sano design tokens", async ({ page }) => {
  await page.goto("/");

  const body = page.locator("body");
  await expect(body).toHaveCSS("background-color", "rgb(255, 248, 245)");
  await expect(body).toHaveCSS("color", "rgb(27, 21, 48)");
  await expect(body).toHaveCSS("font-family", /Source Sans 3/);

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveCSS("font-family", /Quicksand/);
  await expect(heading).toHaveCSS("font-weight", "700");

  const cta = page.getByRole("link", { name: "Iniciar sesión" });
  await expect(cta).toHaveCSS("background-color", "rgb(230, 0, 61)");
  await expect(cta).toHaveCSS("color", "rgb(255, 255, 255)");
  // Pill shape: Tailwind's rounded-full resolves to a very large radius.
  const radius = await cta.evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).borderTopLeftRadius),
  );
  expect(radius).toBeGreaterThanOrEqual(100);
});

test.describe("with the phone in dark mode", () => {
  test.use({ colorScheme: "dark" });

  test("the login form keeps the light brand theme", async ({ page }) => {
    await page.goto("/login");

    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 248, 245)");
    await expect(page.getByLabel("Correo electrónico")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(page.getByRole("button", { name: "Enviar código" })).toHaveCSS(
      "background-color",
      "rgb(230, 0, 61)",
    );
  });
});
