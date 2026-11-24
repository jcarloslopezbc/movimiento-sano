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
    page.getByRole("heading", { level: 1, name: "Movimiento Sano" }),
  ).toBeVisible();
});
