import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Student purchase screens (odd/tasks/e3-payments.md T4): offers, bank transfer instructions.
// Card payment goes through Stripe and is covered by unit tests and a manual smoke test.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run purchase e2e tests");

const PASSWORD = "compra de prueba 2026";
// The same details e2e/payments-admin.spec.ts saves: both specs write the one shared row in parallel.
const CLABE = "012180001234567891";
const BANK = "BBVA";

test("a student requests a bank transfer and sees the CLABE and her reference", async ({ page }) => {
  const email = uniqueEmail("buyer");
  const slug = uniqueEmail("sale").split("@")[0]!.toLowerCase();
  const programTitle = `Programa ${slug}`;
  // The runner supplies one :'email' variable; fixtures are global rows named after the slug.
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', '${programTitle}', 'core_sano', 8, true) returning id
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
     select id, 'Dos meses ${slug}', 1, 1500, 3 from p;
     update public.payment_settings
       set transfer_enabled = true, clabe = '${CLABE}', bank = '${BANK}', recipient = 'Movimiento Sano';`,
    email,
  );
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.getByRole("link", { name: "Comprar un programa" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Elige tu programa" })).toBeVisible();
  const offer = page.getByRole("listitem").filter({ hasText: `Dos meses ${slug}` });
  await expect(offer.getByText("$1,500.00")).toBeVisible();
  await expect(offer.getByText("Acceso por 3 meses")).toBeVisible();
  await expect(offer.getByRole("button", { name: /Pagar con tarjeta/ })).toBeVisible();

  await offer.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(CLABE)).toBeVisible();
  await expect(page.getByText(BANK)).toBeVisible();
  await expect(page.getByText(/^MS-[0-9A-F]{8}$/)).toBeVisible();
  await expect(page.getByText("Tu acceso se abre cuando confirmemos tu transferencia.")).toBeVisible();

  // Another reference is not hers: the not-found page, without any transfer details. The page
  // streams inside Suspense, so the HTTP status is already 200 when notFound() runs.
  await page.goto("/app/compra/transferencia/MS-00000000");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByText(CLABE)).toHaveCount(0);
  // A reference that is not of our format is not found either.
  await page.goto("/app/compra/transferencia/not-a-reference");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});
