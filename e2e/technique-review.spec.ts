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

test("a student sees the review offer, and a paid review waits for her video", async ({ page }) => {
  const email = uniqueEmail("revision-compra");
  await createUserWithPassword(email, PASSWORD);
  try {
    runSqlForEmail(`update public.technique_review_settings set price_mxn = 350, is_active = true;`, email);
    await signInWithPassword(page, email, PASSWORD);
    await expect(page).toHaveURL("/app");
    await page.getByRole("link", { name: /Revisión de técnica/ }).click();
    await expect(page).toHaveURL("/app/revisiones");
    await expect(page.getByRole("heading", { level: 1, name: "Revisión de técnica" })).toBeVisible();
    await expect(page.getByText("$350.00 por revisión")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pagar revisión con tarjeta" })).toBeVisible();
    await expect(page.getByText("Aún no tienes revisiones.")).toBeVisible();

    // The Stripe webhook records the payment (unit-tested); here the database call it makes.
    runSqlForEmail(
      `select public.record_technique_review_payment('cs_e2e_' || gen_random_uuid(), (select id from auth.users where email = :'email'), 35000);`,
      email,
    );
    await page.goto("/app/revisiones?pago=exito");
    await expect(page.getByRole("status")).toContainText("Recibimos tu pago.");
    await expect(page.getByText("Falta tu video")).toBeVisible();

    runSqlForEmail(`update public.technique_review_settings set is_active = false;`, email);
    await page.reload();
    await expect(page.getByText("Por ahora las revisiones no están a la venta.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pagar revisión con tarjeta" })).toHaveCount(0);
  } finally {
    resetSettings();
  }
});

test("a student uploads the video of a paid review and it goes to the coach", async ({ page }) => {
  const email = uniqueEmail("revision-video");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `select public.record_technique_review_payment('cs_e2e_' || gen_random_uuid(), (select id from auth.users where email = :'email'), 35000);`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/revisiones");
  await expect(page.getByText("Falta tu video")).toBeVisible();

  const form = page.getByRole("form", { name: "Enviar video" });
  await form.getByRole("button", { name: "Enviar video" }).click();
  await expect(form.getByText("Escribe qué ejercicio es (hasta 200 caracteres).")).toBeVisible();

  await form.getByLabel("¿Qué ejercicio es?").fill("Sentadilla búlgara");
  await form.getByLabel("Nota para tu coach (opcional)").fill("Siento la rodilla derecha.");
  await form.getByLabel("Video").setInputFiles({ name: "sentadilla.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(256 * 1024, 1) });
  await form.getByRole("button", { name: "Enviar video" }).click();

  await expect(page.getByText("En revisión")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("form", { name: "Enviar video" })).toHaveCount(0);
  expect(
    runSqlForEmail(
      `select status || '|' || exercise || '|' || note || '|' || (video_provider_id is not null) || '|' || (due_at > submitted_at)
         from public.technique_reviews where user_id = (select id from auth.users where email = :'email');`,
      email,
    ),
  ).toBe("submitted|Sentadilla búlgara|Siento la rodilla derecha.|true|true");
});
