import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Pre-sale (odd/tasks/e27-strength-launch.md S4): a program with an "access from" date sells before
// it opens. A purchase starts on that date; the storefront shows it to everyone and Today tells the
// buyer when her program starts. A program without the date still opens the day it is paid.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run pre-sale e2e tests");

const PASSWORD = "preventa de prueba 2026";
// 2099-01-15 is far enough ahead to stay in the future.
const ACCESS_FROM = "2099-01-15";
const ACCESS_FROM_SHOWN = "jueves 15 de enero de 2099";

// A published program on sale: one block with one routine day (home, every level).
function createProgram(accessFrom: string | null): { slug: string; title: string } {
  const slug = uniqueEmail("preventa").split("@")[0]!.toLowerCase();
  const title = `Preventa ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, duration_weeks, is_published, weeks_per_block, access_from)
       values ('${slug}', '${title}', 4, true, 4, ${accessFrom ? `'${accessFrom}'` : "null"}) returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, 1, 'Fuerza 01' from p returning id
     ), t as (
       insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
       select id, 'home', null, 'Casa ${slug}', 4 from p returning id
     ), bt as (
       insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t
     ), d as (
       insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
       select id, 1, 4, 1, 'Pierna ${slug}' from t
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
     select id, 'Bloque ${slug}', null, 998, 3 from p;`,
    "",
  );
  return { slug, title };
}

async function newStudent(email: string) {
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

// A paid card checkout, as the Stripe webhook records it.
function payByCard(email: string, slug: string) {
  runSqlForEmail(
    `select public.record_checkout('cs_presale_' || gen_random_uuid(), u.id, o.id, 998, true)
       from auth.users u, public.program_offers o join public.programs p on p.id = o.program_id
      where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
}

test("a student without the program sees the date its access starts", async ({ page }) => {
  const { title } = createProgram(ACCESS_FROM);
  const email = uniqueEmail("sincompra");
  await newStudent(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  await expect(page.getByRole("region", { name: title }).getByText(`Acceso a partir del ${ACCESS_FROM_SHOWN}`)).toBeVisible();
});

test("a student who bought a pre-sale waits: Today says when her program starts and the storefront says it too", async ({ page }) => {
  const { slug, title } = createProgram(ACCESS_FROM);
  const email = uniqueEmail("preventa-compradora");
  await newStudent(email);
  payByCard(email, slug);
  expect(runSqlForEmail(`select starts_on from public.enrollments e join auth.users u on u.id = e.user_id where u.email = :'email';`, email)).toBe(ACCESS_FROM);

  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(`Tu programa empieza el ${ACCESS_FROM_SHOWN}.`)).toBeVisible();
  // Nothing to train yet.
  await expect(page.getByText(`Pierna ${slug}`)).toHaveCount(0);
  await expect(page.getByText("Aún no tienes un programa")).toHaveCount(0);

  await page.goto("/app/compra");
  await expect(page.getByRole("region", { name: title }).getByText(`Tu compra empieza el ${ACCESS_FROM_SHOWN}`)).toBeVisible();

  // Progress and the library say the same instead of "no program".
  await page.goto("/app/progreso");
  await expect(page.getByText(`Tu programa empieza el ${ACCESS_FROM_SHOWN}.`)).toBeVisible();
  await expect(page.getByText("Aún no tienes un programa")).toHaveCount(0);
  await page.goto("/app/biblioteca");
  await expect(page.getByText(`Tu programa empieza el ${ACCESS_FROM_SHOWN}.`)).toBeVisible();
  await expect(page.getByText("La biblioteca es parte de tu programa")).toHaveCount(0);
});

test("a normal purchase, without an access date, still opens the day it is paid", async ({ page }) => {
  const { slug, title } = createProgram(null);
  const email = uniqueEmail("compra-normal");
  await newStudent(email);
  payByCard(email, slug);
  expect(runSqlForEmail(`select starts_on = (now() at time zone 'America/Mexico_City')::date from public.enrollments e join auth.users u on u.id = e.user_id where u.email = :'email';`, email)).toBe("t");

  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: `Pierna ${slug}` })).toBeVisible();
  await expect(page.getByText("Tu programa empieza el")).toHaveCount(0);
  await page.goto("/app/compra");
  await expect(page.getByRole("region", { name: title }).getByText(/Acceso a partir del|Tu compra empieza el/)).toHaveCount(0);
});

test("a transfer for a pre-sale says when the program starts instead of promising access on confirmation", async ({ page }) => {
  const { slug } = createProgram(ACCESS_FROM);
  const email = uniqueEmail("transferencia-preventa");
  await newStudent(email);
  // The same details e2e/purchase.spec.ts and payments-admin.spec.ts save: the specs share the one settings row.
  runSqlForEmail(`update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano';`, email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  await page.getByRole("listitem").filter({ hasText: `Bloque ${slug}` }).getByRole("button", { name: /Pagar por transferencia/ }).click();
  await expect(page).toHaveURL(/\/app\/compra\/transferencia\/MS-[0-9A-F]{8}$/);
  await expect(page.getByText(`Tu programa empieza el ${ACCESS_FROM_SHOWN}, o el día que confirmemos tu transferencia si es después.`)).toBeVisible();
  await expect(page.getByText("Tu acceso se abre cuando confirmemos tu transferencia.")).toHaveCount(0);
});
