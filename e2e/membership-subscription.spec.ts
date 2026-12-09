import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Membership subscriptions (odd/tasks/e18-membership.md T6, S4, S8): the storefront sells the
// auto-renewing price and her account shows the subscription membership with its auto-renew switch.
// Stripe is not exercised here: opening Checkout, the webhook and the switch's Stripe call are covered
// by unit tests, and the database functions by pgTAP. Rows are scoped to this test's slug.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run membership subscription e2e tests");

const PASSWORD = "membresia de prueba 2026";

test("the storefront sells the auto-renewing price as a subscription that says how often it renews", async ({ page }) => {
  const email = uniqueEmail("suscriptora");
  const slug = uniqueEmail("sus").split("@")[0]!.toLowerCase();
  const planTitle = `Plan ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', 'Programa ${slug}', 'core_sano', 8, true) returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, g, 'Bloque ' || g from p, generate_series(1, 2) g
     ), plan as (
       insert into public.membership_plans (title, is_active) values ('${planTitle}', true) returning id
     ), link as (
       insert into public.membership_plan_programs (plan_id, program_id) select plan.id, p.id from plan, p
     )
     insert into public.membership_prices (plan_id, period, payment_type, price_mxn, is_active)
     select plan.id, v.period::public.membership_period, 'card_recurring', v.price, true
     from plan, (values ('monthly', 199), ('bimonthly', 379), ('annual', 1999)) as v(period, price);`,
    email,
  );
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  const plan = page.getByRole("listitem").filter({ hasText: planTitle }).first();
  const monthly = plan.getByRole("group", { name: `${planTitle}, Mensual` });
  await expect(monthly.getByText("$199.00")).toBeVisible();
  await expect(monthly.getByText("Se renueva cada mes")).toBeVisible();
  await expect(monthly.getByRole("button", { name: /Suscribirme/ })).toBeVisible();
  await expect(plan.getByRole("group", { name: `${planTitle}, Bimestral` }).getByText("Se renueva cada 2 meses")).toBeVisible();
  await expect(plan.getByRole("group", { name: `${planTitle}, Anual` }).getByText("Se renueva cada año")).toBeVisible();
});

test("her account shows an active subscription with its end date and the auto-renew switch, and an ended one without it", async ({ page }) => {
  const email = uniqueEmail("cuenta");
  const slug = uniqueEmail("cta").split("@")[0]!.toLowerCase();
  const planTitle = `Plan ${slug}`;
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
       select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     with plan as (
       insert into public.membership_plans (title, is_active) values ('${planTitle}', true) returning id
     )
     insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on, auto_renew, stripe_subscription_id)
     select u.id, plan.id, v.period::public.membership_period, 'card_recurring', public.access_today() - v.back, public.access_today() + v.ahead, v.renew, v.sub
     from auth.users u, plan, (values ('monthly', 5, 24, true, 'sub_${slug}_a'), ('monthly', 60, -30, false, 'sub_${slug}_b')) as v(period, back, ahead, renew, sub)
     where u.email = :'email';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/cuenta");
  const card = page.getByRole("listitem").filter({ hasText: planTitle });
  await expect(card).toHaveCount(2);
  const active = card.filter({ hasText: "Activa" });
  await expect(active).toContainText("Mensual · Tarjeta con renovación automática");
  await expect(active).toContainText("Hasta el");
  await expect(active).toContainText("conservas tu acceso hasta el");
  await expect(active.getByRole("button", { name: "Desactivar renovación automática" })).toBeVisible();
  const ended = card.filter({ hasText: "Terminada" });
  await expect(ended).toHaveCount(1);
  await expect(ended.getByRole("button")).toHaveCount(0);
});
