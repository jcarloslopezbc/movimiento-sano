import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The full program syllabus (odd/tasks/program-syllabus.md): "Ver programa completo" on the Mis
// programas card and on every available program, the program page /app/programas/[id] with the
// syllabus expanded, and the four states En curso · Disponible · Próximamente · Bloqueado. Rows are
// scoped to each test's slug since the local database keeps the rows of other runs.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run Program syllabus e2e tests");

const PASSWORD = "temario programas 2026";

// A published program on sale with two blocks of 4 weeks and one offer; block 1 carries week themes
// and its week 2 is not published yet, so her syllabus shows every state.
function createProgram(label: string): { slug: string; title: string; id: string } {
  const slug = uniqueEmail(label).split("@")[0]!.toLowerCase();
  const title = `Programa ${slug}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, duration_weeks, is_published, weeks_per_block, description_md)
       values ('${slug}', '${title}', 8, true, 4, 'Descripción ${slug}') returning id
     ), b as (
       insert into public.blocks (program_id, position, title) select id, g, 'Fuerza 0' || g from p, generate_series(1, 2) g returning id, position
     ), t as (
       insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
       select id, 'home', null, 'Casa ${slug}', 4 from p returning id
     ), bt as (
       insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t where b.position = 1
     ), w as (
       insert into public.weeks (block_id, position, focus_md)
       select b.id, g, 'Foco ${slug} semana ' || g from b, generate_series(1, 4) g where b.position = 1
     )
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
     select id, 'Bloque ${slug}', 1, 998, 3 from p;`,
    "",
  );
  // Her week 2 is not published yet: the syllabus says Próximamente and never shows its theme. The
  // update goes after the insert: a data-modifying CTE would not see the rows it inserts.
  runSqlForEmail(
    `update public.weeks w set is_published = false
       from public.blocks b, public.programs p
      where w.block_id = b.id and b.program_id = p.id and p.slug = '${slug}' and b.position = 1 and w.position = 2;`,
    "",
  );
  const id = runSqlForEmail(`select id from public.programs where slug = '${slug}';`, "");
  return { slug, title, id };
}

async function newStudent(email: string) {
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

function enroll(email: string, slug: string) {
  runSqlForEmail(
    `insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
}

test("an enrolled student sees the whole program with every state, and opens it on its own page", async ({ page }) => {
  const mine = createProgram("temario-mio");
  const email = uniqueEmail("temario");
  await newStudent(email);
  enroll(email, mine.slug);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/programas");

  const card = page.getByRole("region", { name: "Mis programas" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: mine.title }) });
  // The syllabus stays collapsed until she asks for it, and the card keeps its actions.
  await expect(card.getByText("Ver programa completo")).toBeVisible();
  // Collapsed: the later blocks are in the DOM but hidden until she opens the disclosure.
  await expect(card.getByText("Fuerza 02")).toBeHidden();
  await expect(card.getByRole("link", { name: /Continuar/ })).toHaveAttribute("href", "/app");
  await expect(card.getByRole("link", { name: "Comprar el siguiente bloque" })).toHaveCount(0);

  await card.getByText("Ver programa completo").click();
  // Nested details: the outer disclosure wraps the block folds, so "details details" targets blocks.
  const block1 = card.locator("details details").filter({ hasText: "Bloque 1: Fuerza 01" });
  const block2 = card.locator("details details").filter({ hasText: "Bloque 2: Fuerza 02" });
  // Her current block says En curso (chip on the block and on Semana 1), with the theme she may read.
  await expect(block1).toContainText("En curso");
  await expect(block1.getByText("En curso")).toHaveCount(2);
  await expect(block1.getByText(`Foco ${mine.slug} semana 1`)).toBeVisible();
  // An unpublished week says Próximamente and never shows its theme.
  await expect(block1.getByText("Próximamente")).toHaveCount(1);
  await expect(block1.getByText(`Foco ${mine.slug} semana 2`)).toHaveCount(0);
  await expect(block1.getByText("Disponible")).toHaveCount(2);
  // Later blocks are visible, not hidden: not bought, so Bloqueado.
  await expect(block2).toContainText("Bloque 2: Fuerza 02");
  await expect(block2.getByText("Bloqueado")).toHaveCount(5);

  // "Abrir programa" opens the program page with the syllabus already expanded.
  await card.getByRole("link", { name: /Abrir programa/ }).click();
  await expect(page).toHaveURL(`/app/programas/${mine.id}`);
  await expect(page.getByRole("heading", { level: 1, name: mine.title })).toBeVisible();
  // The hidden previous route is still in the DOM (React Activity), so first = the new page's node.
  await expect(page.getByText("Bloque 1 · Semana 1").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Continuar/ }).first()).toHaveAttribute("href", "/app");
  // All folds open on the page: block 2's weeks read without a click. Scoped to the syllabus region:
  // the router keeps the previous route tree in the DOM (hidden), so page-wide text queries collide.
  const syllabus = page.getByRole("region", { name: "Temario del programa" });
  await expect(syllabus.getByText("Bloque 2: Fuerza 02")).toBeVisible();
  await expect(syllabus.locator("details").filter({ hasText: "Bloque 2" }).getByText("Bloqueado").first()).toBeVisible();
  await expect(syllabus.locator("details").filter({ hasText: "Bloque 1" }).getByText(`Foco ${mine.slug} semana 1`)).toBeVisible();

  await page.getByRole("link", { name: "Volver a Programas" }).click();
  await expect(page).toHaveURL(/\/app\/programas$/);
});

test("a program she has not bought shows the locked syllabus on the card and on its page", async ({ page }) => {
  const other = createProgram("temario-otro");
  const email = uniqueEmail("temario-libre");
  await newStudent(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/programas");

  const card = page.getByRole("region", { name: "Programas disponibles" }).getByRole("region", { name: other.title });
  // The available program keeps its locked breakdown on the card (blocks, weeks and day names) and
  // reaches the unified syllabus through its own page.
  await expect(card.getByText("Contenido del programa")).toBeVisible();
  await expect(card.getByText("Bloque 1: Fuerza 01 · 4 semanas")).toBeVisible();
  await expect(card.getByText("Bloqueado").first()).toBeVisible();
  await expect(card.getByText("En curso")).toHaveCount(0);
  await expect(card.getByText(`Foco ${other.slug} semana 1`)).toHaveCount(0);

  await card.getByRole("link", { name: /Abrir programa/ }).click();
  await expect(page).toHaveURL(`/app/programas/${other.id}`);
  await expect(page.getByRole("heading", { level: 1, name: other.title })).toBeVisible();
  // Her status and Continuar never appear for a program she has not bought.
  await expect(page.getByText("Bloque 1 · Semana 1")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Continuar/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Comprar/ })).toHaveAttribute("href", "/app/compra");
  const syllabus = page.getByRole("region", { name: "Temario del programa" });
  await expect(syllabus.getByText("Bloque 2: Fuerza 02")).toBeVisible();
  await expect(syllabus.getByText("Bloqueado").first()).toBeVisible();
});

test("an unknown program id answers not found", async ({ page }) => {
  const email = uniqueEmail("temario-404");
  await newStudent(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  // The page streams inside Suspense, so the HTTP status is already 200 when notFound() runs.
  await page.goto("/app/programas/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});
