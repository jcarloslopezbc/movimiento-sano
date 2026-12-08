import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The account screen "Cuenta y Seguridad" (odd/tasks/e13-account-screen.md S1-S7).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run account e2e tests");

const PASSWORD = "cuenta de prueba 2026";

// A student with an active enrollment bought by transfer, her onboarding answers and a display name.
async function enrolledStudent(page: import("@playwright/test").Page, name: string) {
  const email = uniqueEmail("cuenta");
  const slug = email.split("@")[0]!.toLowerCase();
  const reference = `MS-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set display_name = '${name}' where user_id = (select id from auth.users where email = :'email');
     with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true) returning id
     ), o as (
       insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active)
       select id, 'Bimestre ${slug}', 1, 5990, 6, true from p returning id, program_id
     ), e as (
       insert into public.enrollments (user_id, program_id, status, starts_on, source)
       select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'transfer'
         from auth.users u, p where u.email = :'email' returning id, user_id, program_id
     ), a as (
       insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
       select id, 'strength', 'gym', 'intermediate', 'no', 'draft-2026-12-04' from auth.users where email = :'email'
     )
     insert into public.payments (user_id, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn, status, enrollment_id)
     select e.user_id, e.program_id, o.id, 1, 6, 'transfer', '${reference}', 5990, 'paid', e.id from e, o;`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  // The sign-in does not wait for the navigation: assert the URL before going elsewhere.
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");
  return { email, reference };
}

test("the account screen shows the profile, her payment and the sign-out", async ({ page }) => {
  const { email, reference } = await enrolledStudent(page, "Ana Cuenta");

  await expect(page.getByRole("heading", { level: 1, name: "Cuenta y Seguridad" })).toBeVisible();
  await expect(page.getByText("Tu espacio personal")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Ana Cuenta" })).toBeVisible();
  await expect(page.getByRole("main").getByText(email, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Ciudad de México", { exact: true })).toBeVisible();
  await expect(page.getByText("Perfil activo")).toBeVisible();
  await expect(page.getByText("Gimnasio · Intermedio")).toBeVisible();

  const payment = page.getByRole("listitem").filter({ hasText: `Ref. ${reference}` });
  await expect(payment.getByText("SPEI")).toBeVisible();
  await expect(payment.getByText("$5,990")).toBeVisible();
  await expect(payment.getByText("Activa")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Comprar un programa" })).toHaveAttribute("href", "/app/compra");

  await expect(page.getByRole("link", { name: "Aviso de Privacidad y Salud" })).toHaveAttribute("href", "/aviso-de-privacidad");
  await expect(page.getByText("Solicitar exportación")).toHaveCount(0);
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cerrar sesión en todos los dispositivos" })).toBeVisible();
});

test("a student without payments sees the empty state", async ({ page }) => {
  const email = uniqueEmail("cuenta-vacia");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");

  await expect(page.getByText("Aún no tienes pagos.")).toBeVisible();
  // Without answers the "Perfil activo" tile is hidden; the name falls back to the email.
  await expect(page.getByText("Perfil activo")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: email })).toBeVisible();
});

test("she edits her name and time zone and the profile row changes", async ({ page }) => {
  const { email } = await enrolledStudent(page, "Ana Cuenta");

  await page.getByRole("button", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Editar perfil" })).toBeVisible();
  await dialog.getByLabel("Nombre visible").fill("   ");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Escribe tu nombre (máximo 80 caracteres).");

  await dialog.getByLabel("Nombre visible").fill("  Ana María  ");
  await dialog.getByLabel("Zona horaria").selectOption({ label: "Tijuana (GMT-8)" });
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Guardamos tu perfil.");

  expect(
    runSqlForEmail(
      `select display_name || '|' || timezone from public.profiles where user_id = (select id from auth.users where email = :'email');`,
      email,
    ),
  ).toBe("Ana María|America/Tijuana");

  await dialog.getByRole("button", { name: "Cerrar edición" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Ana María" })).toBeVisible();
  await expect(page.getByText("Tijuana", { exact: true })).toBeVisible();
});
