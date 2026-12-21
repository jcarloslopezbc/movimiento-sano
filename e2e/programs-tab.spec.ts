import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The Programas tab: "Mis programas" (what she bought, one state line each) and "Programas disponibles"
// (programs on sale she has not bought, with the storefront's own card). Rows are scoped to each test's
// slug since the local database keeps the rows of other runs.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run Programas tab e2e tests");

const PASSWORD = "pestana programas 2026";
const ACCESS_FROM = "2099-01-15";
const ACCESS_FROM_SHOWN = "jueves 15 de enero de 2099";

// A published program on sale with two blocks (block 1 has a routine day) and one offer.
function createProgram(label: string, accessFrom: string | null = null): { slug: string; title: string } {
  const slug = uniqueEmail(label).split("@")[0]!.toLowerCase();
  const title = `Programa ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, duration_weeks, is_published, weeks_per_block, description_md, access_from)
       values ('${slug}', '${title}', 8, true, 4, 'Descripción ${slug}', ${accessFrom ? `'${accessFrom}'` : "null"}) returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, g, 'Fuerza 0' || g from p, generate_series(1, 2) g returning id, position
     ), t as (
       insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
       select id, 'home', null, 'Casa ${slug}', 4 from p returning id
     ), bt as (
       insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t where b.position = 1
     ), d as (
       insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
       select id, 1, 4, 1, 'Pierna ${slug}' from t
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
     select id, 'Bloque ${slug}', 1, 998, 3 from p;`,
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

test("a student with a program sees her program with Continuar and another one on sale, still locked", async ({ page }) => {
  const mine = createProgram("mio");
  const other = createProgram("otro");
  const email = uniqueEmail("conprograma");
  await newStudent(email);
  runSqlForEmail(
    `insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${mine.slug}';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Programas" }).click();
  await expect(page).toHaveURL(/\/app\/programas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Programas" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Programas" })).toHaveAttribute("aria-current", "page");

  const mis = page.getByRole("region", { name: "Mis programas" });
  const card = mis.getByRole("listitem").filter({ has: page.getByRole("heading", { name: mine.title }) });
  await expect(card.getByText("Bloque 1 · Semana 1")).toBeVisible();
  await expect(card.getByRole("link", { name: /Continuar/ })).toHaveAttribute("href", "/app");
  await expect(mis.getByRole("heading", { name: other.title })).toHaveCount(0);
  await expect(page.getByText("Aún no tienes programas.")).toHaveCount(0);

  const disponibles = page.getByRole("region", { name: "Programas disponibles" });
  const available = disponibles.getByRole("region", { name: other.title });
  await expect(available.getByText(`Descripción ${other.slug}`)).toBeVisible();
  await expect(available.getByText("Contenido del programa")).toBeVisible();
  await expect(available.getByText("2 bloques · 4 semanas por bloque · 1 día por semana")).toBeVisible();
  await expect(available.getByText("Bloque 1: Fuerza 01 · 4 semanas")).toBeVisible();
  await expect(available.getByText("Incluye 2 bloques (del 1 al 2) de 4 semanas · 8 semanas en total")).toBeVisible();
  await expect(available.getByText("$998.00")).toBeVisible();
  await expect(available.getByRole("button", { name: /Pagar con tarjeta/ })).toBeVisible();
  // What she bought is not offered again.
  await expect(disponibles.getByRole("heading", { name: mine.title })).toHaveCount(0);
});

test("a pre-sale buyer sees when her program starts, with nothing to continue yet", async ({ page }) => {
  const { slug, title } = createProgram("preventa", ACCESS_FROM);
  const email = uniqueEmail("preventa");
  await newStudent(email);
  runSqlForEmail(
    `select public.record_checkout('cs_tab_' || gen_random_uuid(), u.id, o.id, 998, true)
       from auth.users u, public.program_offers o join public.programs p on p.id = o.program_id
      where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/programas");

  const card = page.getByRole("region", { name: "Mis programas" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(card.getByText(`Empieza el ${ACCESS_FROM_SHOWN}`)).toBeVisible();
  await expect(card.getByRole("link", { name: /Continuar/ })).toHaveCount(0);
});

test("a student with nothing bought sees the empty state and every program on sale", async ({ page }) => {
  const { title } = createProgram("vacia");
  const email = uniqueEmail("sinnada");
  await newStudent(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/programas");

  await expect(page.getByRole("region", { name: "Mis programas" }).getByText("Aún no tienes programas.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Programas disponibles" }).getByRole("region", { name: title })).toBeVisible();
});

// Staff read every program row through RLS: owning one program must not hide another program's
// locked breakdown, weeks or access mode (L21).
test("a coach who also bought a program still sees the locked breakdown of another one on sale", async ({ page }) => {
  const mine = createProgram("mio-coach");
  const other = createProgram("otro-coach");
  const email = uniqueEmail("coach-compra");
  await newStudent(email);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  runSqlForEmail(
    `insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${mine.slug}';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/programas");

  const disponibles = page.getByRole("region", { name: "Programas disponibles" });
  const available = disponibles.getByRole("region", { name: other.title });
  await expect(available.getByText("Contenido del programa")).toBeVisible();
  await expect(available.getByText("Bloque 1: Fuerza 01 · 4 semanas")).toBeVisible();
  await expect(available.getByText("Bloqueado").first()).toBeVisible();
  await expect(available.getByText("Incluye 2 bloques (del 1 al 2) de 4 semanas · 8 semanas en total")).toBeVisible();
  await expect(disponibles.getByRole("heading", { name: mine.title })).toHaveCount(0);
});
