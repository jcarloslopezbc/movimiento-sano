import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Memberships are hidden when MEMBERSHIPS_ENABLED is not "true". The default e2e server turns them on
// (playwright.config.ts), so this spec runs only against a second server started with the switch off:
//   E2E_MEMBERSHIPS_HIDDEN=1 E2E_BASE_URL=http://127.0.0.1:<port> npx playwright test e2e/hidden-memberships.spec.ts
test.skip(!SECRET_KEY || !process.env.E2E_MEMBERSHIPS_HIDDEN, "Needs a server started without MEMBERSHIPS_ENABLED (see the header)");

const PASSWORD = "membresia oculta 2026";

test("with memberships hidden, a student sees no plans, no Mis programas and finds nothing on its page", async ({ page }) => {
  const email = uniqueEmail("hidden");
  const slug = uniqueEmail("plan").split("@")[0]!.toLowerCase();
  const planTitle = `Plan ${slug}`;
  runSqlForEmail(
    `with plan as (
       insert into public.membership_plans (title, description, is_active) values ('${planTitle}', 'Oculto ${slug}', true) returning id
     )
     insert into public.membership_prices (plan_id, period, payment_type, price_mxn, is_active)
     select plan.id, 'monthly'::public.membership_period, 'card'::public.membership_payment_type, 299, true from plan;`,
    email,
  );
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("link", { name: "Mis programas" })).toHaveCount(0);

  await page.goto("/app/compra");
  await expect(page.getByRole("heading", { name: "Membresías" })).toHaveCount(0);
  await expect(page.getByText(planTitle)).toHaveCount(0);

  // The Programas tab is for everyone; with memberships hidden it lists purchases only, no membership UI.
  await page.goto("/app/programas");
  await expect(page.getByRole("heading", { level: 1, name: "Programas" })).toBeVisible();
  await expect(page.getByText("Aún no tienes una membresía vigente")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ver membresías" })).toHaveCount(0);
  await expect(page.getByText(planTitle)).toHaveCount(0);

  await page.goto("/app/cuenta");
  await expect(page.getByRole("heading", { name: "Mi membresía" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Mis programas" })).toHaveCount(0);
});
