import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// "Mis programas" (odd/tasks/e18-membership.md T5, S5, S8): a member with a current membership starts
// a program of her plan, lands on Today with it, and sees "Continuar" next time. Rows are scoped to
// this test's slug since the local database keeps the rows of other runs.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run membership programs e2e tests");

const PASSWORD = "membresia de prueba 2026";

test("a member starts a program of her plan, lands on Today with it and then continues it", async ({ page }) => {
  const email = uniqueEmail("miembro");
  const slug = uniqueEmail("mis").split("@")[0]!.toLowerCase();
  const alfa = `Alfa ${slug}`;
  const beta = `Beta ${slug}`;
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
       select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     with a as (
       insert into public.programs (slug, title, duration_weeks, is_published)
       values ('a-${slug}', '${alfa}', 8, true) returning id
     ), b as (
       insert into public.programs (slug, title, duration_weeks, is_published)
       values ('b-${slug}', '${beta}', 8, true) returning id
     ), blocks as (
       insert into public.blocks (program_id, position, title)
       select p.id, g, 'Bloque ' || g from (select id from a union all select id from b) p, generate_series(1, 2) g
     ), plan as (
       insert into public.membership_plans (title, is_active) values ('Plan ${slug}', true) returning id
     ), link as (
       insert into public.membership_plan_programs (plan_id, program_id)
       select plan.id, p.id from plan, (select id from a union all select id from b) p
     )
     insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
     select u.id, plan.id, 'monthly', 'card', public.access_today(), public.access_today() + 29
     from auth.users u, plan where u.email = :'email';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  const card = (title: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });

  // She has no enrollment yet: Today offers the programs of her membership instead of selling one.
  await expect(page.getByRole("heading", { level: 1, name: "Empieza tu programa" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Comprar un programa" })).toHaveCount(0);
  await expect(card(alfa)).toContainText(`Plan ${slug}`);
  await expect(card(alfa).getByRole("button", { name: /Empezar/ })).toBeVisible();
  await expect(card(beta).getByRole("button", { name: /Empezar/ })).toBeVisible();

  // "Mis programas" lists the same programs.
  await page.getByRole("link", { name: "Mis programas" }).click();
  await expect(page).toHaveURL(/\/app\/programas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Programas" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Mis programas" })).toBeVisible();
  await expect(card(alfa).getByRole("button", { name: /Empezar/ })).toBeVisible();
  await expect(card(beta).getByRole("button", { name: /Empezar/ })).toBeVisible();

  // Start one from Today: Today shows it, and "Mis programas" now offers to continue it.
  await page.goto("/app");
  await card(alfa).getByRole("button", { name: /Empezar/ }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText(`${alfa}, bloque 1`, { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Mis programas" }).click();
  await expect(card(alfa).getByRole("button", { name: /Continuar/ })).toBeVisible();
  await expect(card(beta).getByRole("button", { name: /Empezar/ })).toBeVisible();

  // Start the other one, then continue the first: Today follows the last she chose.
  await card(beta).getByRole("button", { name: /Empezar/ }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText(`${beta}, bloque 1`, { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Mis programas" }).click();
  await card(alfa).getByRole("button", { name: /Continuar/ }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText(`${alfa}, bloque 1`, { exact: false })).toBeVisible();
});

test("without a current membership, Today offers a purchase and Mis programas points to the memberships", async ({ page }) => {
  const email = uniqueEmail("sinmembresia");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  // Without a membership, Today keeps offering a purchase.
  await expect(page.getByRole("heading", { level: 1, name: "Aún no tienes un programa" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Empieza tu programa" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Comprar un programa" })).toHaveAttribute("href", "/app/compra");

  await page.goto("/app/programas");
  await expect(page.getByRole("heading", { name: "Aún no tienes una membresía vigente" })).toBeVisible();
  await page.getByRole("link", { name: "Ver membresías" }).click();
  await expect(page).toHaveURL(/\/app\/compra$/);
});
