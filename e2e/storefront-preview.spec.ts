import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Storefront sheet (odd/tasks/e27-strength-launch.md S2, S3): a student without the program reads
// its description and the locked breakdown at /app/compra; a buyer keeps her own outline.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run storefront preview e2e tests");

const PASSWORD = "vista previa de prueba 2026";

// A published program on sale with a described block 1 (routine of two days) and a block 2 with no days yet.
function createProgram(): { slug: string; title: string } {
  const slug = uniqueEmail("vista").split("@")[0]!.toLowerCase();
  const title = `Fuerza ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, duration_weeks, is_published, weeks_per_block, description_md)
       values ('${slug}', '${title}', 16, true, 8, E'Sistema de fuerza progresiva ${slug}.\\nSeis bloques de ocho semanas.') returning id
     ), b as (
       insert into public.blocks (program_id, position, title, goal_md)
       select id, g, 'Fuerza 0' || g, case when g = 1 then 'Estímulo inicial ${slug}' end from p, generate_series(1, 2) g returning id, position
     ), t as (
       insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
       select id, 'home', null, 'Casa ${slug}', 8 from p returning id
     ), bt as (
       insert into public.block_templates (block_id, workout_template_id, week_offset)
       select b.id, t.id, 0 from b, t where b.position = 1
     ), d as (
       insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
       select t.id, 1, 1, g, case g when 1 then 'Tren inferior' else 'Tren superior y core' end from t, generate_series(1, 2) g returning id
     ), ex as (
       insert into public.exercises (name) values ('Puente secreto ${slug}') returning id
     ), de as (
       insert into public.day_exercises (workout_day_id, position, exercise_id)
       select d.id, 1, ex.id from d, ex limit 1
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
     select id, 'Bloque ${slug}', 1, 998, 3 from p;`,
    "",
  );
  return { slug, title };
}

function answerOnboarding(email: string) {
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

test("a student without the program reads its description and the locked breakdown, never exercises", async ({ page }) => {
  const { slug, title } = createProgram();
  const email = uniqueEmail("sinprograma");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  const program = page.getByRole("region", { name: title });
  await expect(program.getByText(`Sistema de fuerza progresiva ${slug}.`)).toBeVisible();
  await expect(program.getByText("Seis bloques de ocho semanas.")).toBeVisible();

  const blocks = program.getByRole("list", { name: `Bloques de ${title}` });
  const first = blocks.getByRole("listitem").filter({ hasText: "Bloque 1: Fuerza 01" });
  await expect(first.getByText("Bloqueado")).toBeVisible();
  await expect(first.getByText("Bloque 1: Fuerza 01 · 8 semanas")).toBeVisible();
  await expect(program.getByText("2 bloques · 8 semanas por bloque · 2 días por semana")).toBeVisible();
  // The first block starts open: its weeks and day names read without a click.
  const weeks = first.getByRole("list", { name: "Semanas del bloque 1" });
  await expect(weeks.locator(":scope > li")).toHaveCount(8);
  await expect(weeks.locator(":scope > li").first().getByText("Semana 1")).toBeVisible();
  await expect(first.getByText("Día 1 · Tren inferior")).toBeVisible();
  await expect(first.getByText("Día 2 · Tren superior y core")).toBeVisible();
  // A week with no week row counts as published (S6): it lists only its number while it has no days.
  await expect(weeks.locator(":scope > li").nth(1)).toHaveText("Semana 2");
  await expect(blocks.getByRole("listitem").filter({ hasText: "Bloque 2: Fuerza 02" }).getByText("Bloqueado")).toBeVisible();

  // Names only: nothing of the exercises reaches the page.
  await expect(page.getByText(`Puente secreto ${slug}`)).toHaveCount(0);
  // The offers keep working next to the preview, and say how many weeks a block includes.
  await expect(program.getByText("Incluye 2 bloques (del 1 al 2) de 8 semanas · 16 semanas en total")).toBeVisible();
});

test("a student who bought the program keeps her outline and sees no locked preview", async ({ page }) => {
  const { slug, title } = createProgram();
  const email = uniqueEmail("compradora");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  runSqlForEmail(
    `insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/app/compra");
  const program = page.getByRole("region", { name: title });
  const outline = program.getByRole("list", { name: `Tus bloques de ${title}` });
  await expect(outline.getByText("Bloque 1: Fuerza 01")).toBeVisible();
  await expect(outline.getByText("Bloque 2: Fuerza 02")).toBeVisible();
  await expect(program.getByText("Sin comprar")).toBeVisible();
  await expect(program.getByText("Bloqueado")).toHaveCount(0);
  await expect(program.getByText(`Sistema de fuerza progresiva ${slug}.`)).toHaveCount(0);
});

test("the description a coach saves in the CMS reaches a student without the program", async ({ page, browser }) => {
  const { slug, title } = createProgram();
  const programId = runSqlForEmail(`select id from public.programs where slug = '${slug}';`, "");
  const coachEmail = uniqueEmail("coach-desc");
  await createUserWithPassword(coachEmail, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, coachEmail);
  await signInWithPassword(page, coachEmail, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto(`/admin/programas/${programId}`);
  const data = page.getByRole("form", { name: "Datos del programa" });
  await data.getByLabel("Descripción para la tienda", { exact: true }).fill(`Texto de la coach ${slug}.`);
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");

  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  const email = uniqueEmail("alumna-desc");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(studentPage, email, PASSWORD);
  await expect(studentPage).toHaveURL("/app");
  await studentPage.goto("/app/compra");
  await expect(studentPage.getByRole("region", { name: title }).getByText(`Texto de la coach ${slug}.`)).toBeVisible();
  await studentContext.close();
});
