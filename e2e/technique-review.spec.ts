import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, signInWithPassword, uniqueEmail } from "./support";

const PASSWORD = "contrasena-segura-123";

// technique_review_settings is one shared row: every test that writes it lives in this file, run in order.
test.describe.configure({ mode: "serial" });

function resetSettings() {
  runSqlForEmail(`update public.technique_review_settings set price_mxn = 350, is_active = false;`, "");
}

test("a coach sets the review price and puts it on sale", async ({ page }) => {
  const email = uniqueEmail("revision-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  try {
    await signInWithPassword(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/(app|admin)/);

    await page.goto("/admin");
    await page.getByRole("link", { name: "Revisiones", exact: true }).first().click();
    await expect(page).toHaveURL("/admin/revisiones");
    await expect(page.getByRole("heading", { level: 1, name: "Revisiones de técnica" })).toBeVisible();

    await page.getByLabel("Precio por revisión (MXN)").fill("5");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Escribe un precio entre $10 y $99,999.99, por ejemplo 350.")).toBeVisible();

    await page.getByLabel("Precio por revisión (MXN)").fill("$1,250.50");
    await page.getByLabel("A la venta").check();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Listo. Guardamos el precio de la revisión.")).toBeVisible();
    expect(runSqlForEmail(`select price_mxn || '|' || is_active from public.technique_review_settings;`, email)).toBe("1250.50|true");
  } finally {
    resetSettings();
  }
});

test("a student opening /admin/revisiones is sent back to the app", async ({ page }) => {
  const email = uniqueEmail("revision-alumna");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app/);
  await page.goto("/admin/revisiones");
  await expect(page).toHaveURL("/app");
});
