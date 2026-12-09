import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Student purchase screens (odd/tasks/e3-payments.md T4): offers, bank transfer instructions.
// Card payment goes through Stripe and is covered by unit tests and a manual smoke test.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run purchase e2e tests");

const PASSWORD = "compra de prueba 2026";
// The same details e2e/payments-admin.spec.ts saves: both specs write the one shared row in parallel.
const CLABE = "012180001234567891";
const BANK = "BBVA";
// Shown in groups of four, as in the Stitch design; copied without spaces.
const CLABE_SHOWN = "0121 8000 1234 5678 91";

test("a student requests a bank transfer and sees the CLABE and her reference", async ({ page, context }) => {
  const email = uniqueEmail("buyer");
  const slug = uniqueEmail("sale").split("@")[0]!.toLowerCase();
  const programTitle = `Programa ${slug}`;
  // The runner supplies one :'email' variable; fixtures are global rows named after the slug.
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', '${programTitle}', 'core_sano', 8, true) returning id
     ), b as (
       -- A program with no blocks has nothing to sell.
       insert into public.blocks (program_id, position, title) select id, g, 'Bloque ' || g from p, generate_series(1, 2) g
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

  // Without an enrollment the Today screen also links to the purchase; use the account screen.
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Cuenta" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cuenta y Seguridad" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Comprar un programa" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Elige tu programa" })).toBeVisible();
  const offer = page.getByRole("listitem").filter({ hasText: `Dos meses ${slug}` });
  await expect(offer.getByText("$1,500.00")).toBeVisible();
  await expect(offer.getByText("Acceso por 3 meses")).toBeVisible();
  await expect(offer.getByRole("button", { name: /Pagar con tarjeta/ })).toBeVisible();

  await offer.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(CLABE_SHOWN)).toBeVisible();
  await expect(page.getByText(BANK)).toBeVisible();
  const reference = page.getByText(/^MS-[0-9A-F]{8}$/);
  await expect(reference).toBeVisible();
  await expect(page.getByText("Pago pendiente por confirmar")).toBeVisible();
  await expect(page.getByText("Tu acceso se abre cuando confirmemos tu transferencia.")).toBeVisible();

  // Copy buttons put the exact values on the clipboard.
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copiar CLABE" }).click();
  await expect(page.getByRole("status").filter({ hasText: "CLABE copiada" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CLABE);
  await page.getByRole("button", { name: "Copiar referencia" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Referencia copiada" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await reference.textContent());

  // Another reference is not hers: the not-found page, without any transfer details. The page
  // streams inside Suspense, so the HTTP status is already 200 when notFound() runs.
  await page.goto("/app/compra/transferencia/MS-00000000");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByText(CLABE_SHOWN)).toHaveCount(0);
  // A reference that is not of our format is not found either.
  await page.goto("/app/compra/transferencia/not-a-reference");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});
