import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Onboarding after the first purchase (odd/tasks/e4-onboarding.md S1-S4).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run onboarding e2e tests");

const PASSWORD = "onboarding de prueba 2026";

function enroll(email: string) {
  const slug = uniqueEmail("onb").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `insert into public.programs (slug, title, duration_weeks, is_published)
       values ('${slug}', 'Programa ${slug}', 8, true);
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p
      where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
}

function storedAnswers(email: string): string {
  return runSqlForEmail(
    `select a.goal || '|' || a.environment || '|' || a.level || '|' || a.postpartum_status || '|' ||
            array_to_string(a.conditions, ',') || '|' || a.legal_version || '|' ||
            (a.health_disclaimer_accepted_at is not null) || '|' || (a.privacy_accepted_at is not null)
       from public.onboarding_answers a join auth.users u on u.id = a.user_id where u.email = :'email';`,
    email,
  );
}

test("after her first purchase a student answers the onboarding once, and the purchase flow stays open", async ({ page }) => {
  const email = uniqueEmail("onb-alumna");
  await createUserWithPassword(email, PASSWORD);
  enroll(email);
  await signInWithPassword(page, email, PASSWORD);

  // Every student page sends her to the onboarding, except the purchase flow.
  await expect(page).toHaveURL("/app/onboarding");
  await expect(page.getByRole("heading", { level: 1, name: "Cuéntanos de ti" })).toBeVisible();
  await page.goto("/app/cuenta");
  await expect(page).toHaveURL("/app/onboarding");
  await page.goto("/app/compra");
  await expect(page).toHaveURL("/app/compra");
  await expect(page.getByRole("heading", { level: 1, name: "Elige tu programa" })).toBeVisible();

  // Nothing chosen: one message per required answer and per acceptance.
  await page.goto("/app/onboarding");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Revisa" })).toHaveText("Revisa las respuestas marcadas.");
  for (const message of [
    "Elige tu objetivo.",
    "Elige dónde entrenas.",
    "Elige tu nivel.",
    "Elige una opción.",
    "Acepta el deslinde de responsabilidad para continuar.",
    "Acepta el aviso de privacidad para continuar.",
  ]) {
    await expect(page.getByText(message)).toBeVisible();
  }

  // A partial answer is kept after the failed save.
  await page.getByRole("group", { name: "Objetivo" }).getByLabel("Perder grasa").check();
  await page.getByRole("group", { name: "Dónde entrenas" }).getByLabel("Casa").check();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByText("Elige tu nivel.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Objetivo" }).getByLabel("Perder grasa")).toBeChecked();
  await expect(page.getByRole("group", { name: "Dónde entrenas" }).getByLabel("Casa")).toBeChecked();

  await expect(page.getByText("Borrador pendiente de revisión legal")).toHaveCount(0);
  await expect(page.getByText("Cuéntanos un poco de ti para conocerte mejor")).toBeVisible();
  await page.getByRole("group", { name: "Nivel" }).getByLabel("Básico").check();
  await page.getByRole("group", { name: "Posparto" }).getByLabel("Sí, menos de 6 meses").check();
  await page.getByLabel("Dolor lumbar").check();
  await page.getByLabel("Rodilla", { exact: true }).check();
  await page.getByLabel("Leí y acepto el deslinde de responsabilidad.").check();
  await page.getByRole("checkbox", { name: /aviso de privacidad/ }).check();
  await page.getByRole("button", { name: "Empezar" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Tu rutina se está preparando" })).toBeVisible();
  expect(storedAnswers(email)).toBe("fat_loss|home|basic|under_6_months|Dolor lumbar,Rodilla|2026-12-21|true|true");

  // Answered: the onboarding is no longer offered and the other pages open.
  await page.goto("/app/onboarding");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");
  await expect(page).toHaveURL("/app/cuenta");
});

test("a student without a purchase is not asked for the onboarding", async ({ page }) => {
  const email = uniqueEmail("onb-sin-compra");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/onboarding");
  await expect(page).toHaveURL("/app");
});

// Staff testing the student app: never sent to the questionnaire, but the Today card opens it.
test("staff with an enrollment can open and answer the questionnaire from Today", async ({ page }) => {
  const email = uniqueEmail("onb-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  enroll(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/(app|admin)$/);

  // Not forced: other student pages still open.
  await page.goto("/app/cuenta");
  await expect(page).toHaveURL("/app/cuenta");

  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Cuéntanos de ti" })).toBeVisible();
  await page.getByRole("link", { name: "Contestar el cuestionario" }).click();
  await expect(page).toHaveURL("/app/onboarding");
  await page.getByRole("group", { name: "Objetivo" }).getByLabel("Perder grasa").check();
  await page.getByRole("group", { name: "Dónde entrenas" }).getByLabel("Casa").check();
  await page.getByRole("group", { name: "Nivel" }).getByLabel("Básico").check();
  await page.getByRole("group", { name: "Posparto" }).getByLabel("No", { exact: true }).check();
  await page.getByLabel("Leí y acepto el deslinde de responsabilidad.").check();
  await page.getByRole("checkbox", { name: /aviso de privacidad/ }).check();
  await page.getByRole("button", { name: "Empezar" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Tu rutina se está preparando" })).toBeVisible();
  expect(storedAnswers(email)).toMatch(/^fat_loss\|home\|basic\|no\|/);
});

test("the privacy notice is public", async ({ page }) => {
  await page.goto("/aviso-de-privacidad");
  await expect(page).toHaveURL("/aviso-de-privacidad");
  await expect(page.getByRole("heading", { level: 1, name: "Aviso de privacidad" })).toBeVisible();
  await expect(page.getByText("datos personales sensibles")).toBeVisible();
  await expect(page.getByText("Laura Hernandez Vizcaya")).toBeVisible();
  await expect(page.getByText("lauravizcaya@movimientosano.online").first()).toBeVisible();
  await expect(page.getByText("Borrador pendiente de revisión legal")).toHaveCount(0);
  await expect(page.getByText("LFPDPPP")).toHaveCount(0);
});
