import { expect, type Page, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Launch prices (odd/tasks/e27-strength-launch.md S5): an offer can carry a promo price valid through a
// date. The storefront shows the regular price struck through, the promo and its last day; a bank
// transfer records the price in force; from the next day only the regular price applies.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run launch price e2e tests");

const PASSWORD = "precio de lanzamiento 2026";
// Far ahead so the promo stays in force while the specs run; 2099-12-31 is a Thursday.
const PROMO_UNTIL = "2099-12-31";
const PROMO_UNTIL_SHOWN = "jueves 31 de diciembre de 2099";

// A published program on sale with two blocks and one offer (regular 998), with or without a promo.
function createProgram(promo: boolean): { slug: string; title: string } {
  const slug = uniqueEmail("lanzamiento").split("@")[0]!.toLowerCase();
  const title = `Lanzamiento ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, duration_weeks, is_published) values ('${slug}', '${title}', 8, true) returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, g, 'Bloque ' || g from p, generate_series(1, 2) g
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months, promo_price_mxn, promo_until)
     select id, 'Bloque ${slug}', null, 998, 3, ${promo ? `899, '${PROMO_UNTIL}'` : "null, null"} from p;
     update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano';`,
    "",
  );
  return { slug, title };
}

async function signInStudent(page: Page, label: string) {
  const email = uniqueEmail(label);
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  return email;
}

test("the storefront shows the regular price struck through, the launch price and its last day, and a transfer records the launch price", async ({ page }) => {
  const { slug } = createProgram(true);
  await signInStudent(page, "promo-compradora");
  await page.goto("/app/compra");
  const offer = page.getByRole("listitem").filter({ hasText: `Bloque ${slug}` });
  await expect(offer.locator("s")).toHaveText("Antes $998.00");
  await expect(offer.getByText("$899.00", { exact: true })).toBeVisible();
  await expect(offer.getByText(`Precio de lanzamiento hasta el ${PROMO_UNTIL_SHOWN}`)).toBeVisible();

  await offer.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(/^MS-[0-9A-F]{8}$/)).toBeVisible();
  await expect(page.getByText("Monto a transferir: $899.00")).toBeVisible();
});

test("the day after the promo only the regular price shows, and a new transfer records it", async ({ page }) => {
  const { slug } = createProgram(true);
  await signInStudent(page, "promo-vencida");
  // The last day was yesterday (Mexico City): nobody touched the offer.
  runSqlForEmail(
    `update public.program_offers o set promo_until = (now() at time zone 'America/Mexico_City')::date - 1
       from public.programs p where p.id = o.program_id and p.slug = '${slug}';`,
    "",
  );
  await page.goto("/app/compra");
  const offer = page.getByRole("listitem").filter({ hasText: `Bloque ${slug}` });
  await expect(offer.getByText("$998.00", { exact: true })).toBeVisible();
  await expect(offer.locator("s")).toHaveCount(0);
  await expect(offer.getByText(/Precio de lanzamiento/)).toHaveCount(0);

  await offer.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(/^MS-[0-9A-F]{8}$/)).toBeVisible();
  await expect(page.getByText("Monto a transferir: $998.00")).toBeVisible();
});

test("an offer without a promo still shows and charges its regular price", async ({ page }) => {
  const { slug } = createProgram(false);
  await signInStudent(page, "sin-promo");
  await page.goto("/app/compra");
  const offer = page.getByRole("listitem").filter({ hasText: `Bloque ${slug}` });
  await expect(offer.getByText("$998.00", { exact: true })).toBeVisible();
  await expect(offer.locator("s")).toHaveCount(0);
  await offer.getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(/^MS-[0-9A-F]{8}$/)).toBeVisible();
  await expect(page.getByText("Monto a transferir: $998.00")).toBeVisible();
});

test("a coach saves a launch price, is refused one that is not below the regular price, and clears it", async ({ page }) => {
  const { slug } = createProgram(false);
  const coach = uniqueEmail("promo-coach");
  await createUserWithPassword(coach, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, coach);
  await signInWithPassword(page, coach, PASSWORD);
  await expect(page).toHaveURL("/app");
  const programId = runSqlForEmail(`select id from public.programs where slug = '${slug}';`, "");
  await page.goto(`/admin/programas/${programId}`);
  const sale = page.getByRole("region", { name: "Venta" });
  await sale.getByText(`Editar Bloque ${slug}`).click();
  const form = sale.getByRole("form", { name: `Oferta Bloque ${slug}` });

  // The day without the price, and a price that is not below the regular one, are refused.
  await form.getByLabel("Válido hasta (AAAA-MM-DD)").fill(PROMO_UNTIL);
  await form.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(form).toContainText("Escribe también el precio de lanzamiento");
  await form.getByLabel("Precio de lanzamiento (MXN)").fill("998");
  await form.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(form).toContainText("El precio de lanzamiento debe ser menor que el precio regular.");

  await form.getByLabel("Precio de lanzamiento (MXN)").fill("899");
  await form.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(form).toContainText("Guardado.");
  expect(runSqlForEmail(`select promo_price_mxn || ' ' || promo_until from public.program_offers o join public.programs p on p.id = o.program_id where p.slug = '${slug}';`, "")).toBe(`899.00 ${PROMO_UNTIL}`);
  await expect(sale.getByRole("list", { name: "Ofertas" })).toContainText(`lanzamiento $899.00 hasta ${PROMO_UNTIL}`);

  // Emptying both fields removes the promo.
  await form.getByLabel("Precio de lanzamiento (MXN)").fill("");
  await form.getByLabel("Válido hasta (AAAA-MM-DD)").fill("");
  await form.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(form).toContainText("Guardado.");
  expect(runSqlForEmail(`select promo_price_mxn is null and promo_until is null from public.program_offers o join public.programs p on p.id = o.program_id where p.slug = '${slug}';`, "")).toBe("t");
});
