import { expect, test } from "@playwright/test";

test("health endpoint reports ok", async ({ request }) => {
  const response = await request.get("/api/health");

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok" });
});

test("home page renders the brand in Spanish", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Movimiento Sano");
  await expect(page.locator("html")).toHaveAttribute("lang", "es-MX");
  await expect(
    page.getByRole("heading", { level: 1, name: "Movimiento Sano" }),
  ).toBeVisible();
});
