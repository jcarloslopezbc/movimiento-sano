import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Student storefront of membership plans (odd/tasks/e18-membership.md T4, S3, S8): a plan with its
// prices by period, and a bank transfer that lands on the instructions with her reference. Card
// payment goes through Stripe and is covered by unit tests and a manual smoke test.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run membership purchase e2e tests");

const PASSWORD = "membresia de prueba 2026";
// The same details e2e/purchase.spec.ts saves: specs write the one shared row in parallel.
const CLABE = "012180001234567891";
const BANK = "BBVA";
const CLABE_SHOWN = "0121 8000 1234 5678 91";

test("a student sees a membership plan with its prices and requests a transfer", async ({ page }) => {
  const email = uniqueEmail("member");
  const slug = uniqueEmail("plan").split("@")[0]!.toLowerCase();
  const planTitle = `Plan ${slug}`;
  const programTitle = `Programa ${slug}`;
  // The program has an offer so a student may read its title (as on the program storefront).
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', '${programTitle}', 'core_sano', 8, true) returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, g, 'Bloque ' || g from p, generate_series(1, 2) g
     ), o as (
       insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
       select id, 'Oferta ${slug}', 1, 1500, 3 from p
     ), plan as (
       insert into public.membership_plans (title, description, is_active) values ('${planTitle}', 'Todo incluido ${slug}', true) returning id
     ), link as (
       insert into public.membership_plan_programs (plan_id, program_id) select plan.id, p.id from plan, p
     )
     insert into public.membership_prices (plan_id, period, payment_type, price_mxn, is_active)
     select plan.id, v.period::public.membership_period, v.type::public.membership_payment_type, v.price, true
     from plan, (values
       ('monthly', 'card', 299), ('monthly', 'transfer', 249), ('annual', 'card', 2999), ('monthly', 'card_recurring', 199)
     ) as v(period, type, price);
     update public.payment_settings
       set transfer_enabled = true, clabe = '${CLABE}', bank = '${BANK}', recipient = 'Movimiento Sano';`,
    email,
  );
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  const plan = page.getByRole("listitem").filter({ hasText: planTitle }).first();
  await expect(plan.getByText(`Todo incluido ${slug}`)).toBeVisible();
  await expect(plan.getByText(`Incluye ${programTitle}`)).toBeVisible();

  const monthly = plan.getByRole("group", { name: `${planTitle}, Mensual` });
  await expect(monthly.getByText("$299.00")).toBeVisible();
  await expect(monthly.getByText("$249.00")).toBeVisible();
  await expect(monthly.getByRole("button", { name: /Pagar con tarjeta/ })).toBeVisible();
  // The auto-renewing price is sold as a subscription.
  await expect(monthly.getByText("$199.00")).toBeVisible();
  await expect(monthly.getByRole("button", { name: /Suscribirme/ })).toBeVisible();
  const annual = plan.getByRole("group", { name: `${planTitle}, Anual` });
  await expect(annual.getByText("$2,999.00")).toBeVisible();

  await monthly.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(CLABE_SHOWN)).toBeVisible();
  await expect(page.getByText(BANK)).toBeVisible();
  await expect(page.getByText(/^MS-[0-9A-F]{8}$/)).toBeVisible();
  await expect(page.getByText("Monto a transferir:").locator("..")).toContainText("$249.00");
  await expect(page.getByText("Pago pendiente por confirmar")).toBeVisible();
});
