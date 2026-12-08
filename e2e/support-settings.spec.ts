import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, signInWithPassword, uniqueEmail } from "./support";

const PASSWORD = "contrasena-segura-123";

// support_settings is one shared row: every test that writes it lives in this file, run in order.
test.describe.configure({ mode: "serial" });

function setSupport(whatsapp: string | null, mail: string | null) {
  const literal = (value: string | null) => (value === null ? "null" : `'${value}'`);
  runSqlForEmail(`update public.support_settings set whatsapp_number = ${literal(whatsapp)}, email = ${literal(mail)};`, "");
}

test("a coach saves the support contact, and a student cannot open the page", async ({ page }) => {
  const email = uniqueEmail("soporte-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  try {
    await signInWithPassword(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/(app|admin)/);

    await page.goto("/admin");
    await page.getByRole("link", { name: "Soporte", exact: true }).first().click();
    await expect(page).toHaveURL("/admin/soporte");
    await expect(page.getByRole("heading", { level: 1, name: "Soporte" })).toBeVisible();

    await page.getByLabel("Número de WhatsApp").fill("12345");
    await page.getByLabel("Correo de soporte").fill("Soporte@Correo.com");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Escribe el número con lada del país, solo dígitos, espacios o guiones (8 a 15 dígitos).")).toBeVisible();

    await page.getByLabel("Número de WhatsApp").fill("+52 1 55 1234 5678");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Listo. Guardamos el contacto de soporte.")).toBeVisible();
    await expect(page.getByRole("link", { name: "https://wa.me/5215512345678" })).toBeVisible();
    expect(runSqlForEmail(`select whatsapp_number || '|' || email from public.support_settings;`, email)).toBe("5215512345678|soporte@correo.com");
  } finally {
    runSqlForEmail(`update public.support_settings set whatsapp_number = null, email = null;`, email);
  }
});

test("a student opening /admin/soporte is sent back to the app", async ({ page }) => {
  const email = uniqueEmail("soporte-alumna");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app/);
  await page.goto("/admin/soporte");
  await expect(page).toHaveURL("/app");
});

test("the support card follows the contact the admin configured", async ({ page }) => {
  // A student without an enrollment: the account screen opens without the onboarding.
  const email = uniqueEmail("soporte-alumna");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");
  try {
    setSupport("5215512345678", "soporte@correo.com");
    await page.reload();
    const card = page.getByRole("heading", { level: 2, name: "Ayuda y soporte" });
    await expect(card).toBeVisible();
    await expect(page.getByText("Escríbenos de lunes a viernes de 9:00 a 18:00 h (CDMX).")).toBeVisible();
    const whatsapp = page.getByRole("link", { name: "WhatsApp" });
    await expect(whatsapp).toHaveAttribute("href", "https://wa.me/5215512345678");
    await expect(whatsapp).toHaveAttribute("target", "_blank");
    await expect(page.getByRole("link", { name: "Correo" })).toHaveAttribute("href", "mailto:soporte@correo.com");

    setSupport(null, "soporte@correo.com");
    await page.reload();
    await expect(page.getByRole("link", { name: "WhatsApp" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Correo" })).toBeVisible();

    setSupport(null, null);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Cuenta y Seguridad" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Ayuda y soporte" })).toHaveCount(0);
  } finally {
    setSupport(null, null);
  }
});
