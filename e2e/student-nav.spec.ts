import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The student bottom navigation from the Stitch design: five tabs (Hoy, Programas, Progreso,
// Biblioteca, Cuenta). The inbox is not a tab anymore (push-notifications T10): Avisos lives in
// Cuenta, and the Cuenta tab carries the unread dot.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run student navigation e2e tests");

const PASSWORD = "navegacion de prueba 2026";

function answerOnboarding(email: string) {
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

// The onboarding is due once she has an enrollment.
function enroll(email: string) {
  const slug = uniqueEmail("nav").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `insert into public.programs (slug, title, duration_weeks, is_published) values ('${slug}', 'Programa ${slug}', 48, true);
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
}

test("the bottom tabs reach every student screen and mark the current one", async ({ page }) => {
  const email = uniqueEmail("navegacion");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link")).toHaveText(["Hoy", "Programas", "Progreso", "Biblioteca", "Cuenta"]);
  await expect(nav.getByRole("link")).toHaveCount(5);
  await expect(nav.getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");
  // The old list of account links on the home is gone.
  await expect(page.getByRole("navigation", { name: "Tu cuenta" })).toHaveCount(0);

  const screens: Array<[string, RegExp, string]> = [
    ["Programas", /\/app\/programas$/, "Programas"],
    ["Progreso", /\/app\/progreso$/, "Mi progreso"],
    ["Biblioteca", /\/app\/biblioteca$/, "Biblioteca Terapéutica"],
    ["Cuenta", /\/app\/cuenta$/, "Cuenta y Seguridad"],
  ];
  for (const [tab, url, heading] of screens) {
    await nav.getByRole("link", { name: tab }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(nav.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  }

  // The account screen holds who is signed in, the purchase link and the sign-out.
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Comprar un programa" })).toHaveAttribute("href", "/app/compra");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/login");
});

test("the bottom tabs are hidden during onboarding and the purchase", async ({ page }) => {
  const email = uniqueEmail("navoculta");
  await createUserWithPassword(email, PASSWORD);
  enroll(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app\/onboarding/);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);

  answerOnboarding(email);
  await page.goto("/app/compra");
  await expect(page.getByRole("heading", { level: 1, name: "Elige tu programa" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);
});
