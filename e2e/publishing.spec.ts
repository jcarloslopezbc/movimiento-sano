import { expect, type Page, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Gradual publishing (odd/tasks/e27-strength-launch.md S6): weeks and routine versions are published
// one by one. A buyer never reads or advances into what is not published, her version is never
// swapped silently, the storefront says "Próximamente", and staff toggle both in the CMS.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run publishing e2e tests");

const PASSWORD = "publicacion gradual 2026";

type Seed = {
  // Her onboarding environment.
  environment?: "home" | "gym";
  // Whether the gym routine exists, and is published.
  gym?: "none" | "published" | "unpublished";
  // Week rows to create (block week -> published); weeks without a row are open.
  weeks?: Record<number, boolean>;
  // Where she is stored; she bought block 1 only, and completed `completed` days of that week.
  position?: [number, number];
  completed?: number;
  // Whether she bought it (else only the program exists, on sale).
  bought?: boolean;
};

// A published 4-week program on sale: one block, a home routine published, optionally a gym one, two
// days that cover every week of the block.
function seed(email: string, options: Seed = {}): { slug: string; title: string; programId: string; blockId: string; homeId: string } {
  const { environment = "home", gym = "none", weeks = {}, position = [1, 1], completed = 0, bought = true } = options;
  const slug = uniqueEmail("pub").split("@")[0]!.toLowerCase();
  const title = `Publicación ${slug}`;
  const weekRows = Object.entries(weeks)
    .map(([week, published]) => `insert into public.weeks (block_id, position, is_published) select b.id, ${week}, ${published} from public.blocks b join public.programs p on p.id = b.program_id where p.slug = '${slug}';`)
    .join("\n");
  const out = runSqlForEmail(
    `insert into public.programs (slug, title, duration_weeks, is_published, weeks_per_block) values ('${slug}', '${title}', 16, true, 4);
     insert into public.blocks (program_id, position, title) select id, 1, 'Fuerza 01' from public.programs where slug = '${slug}';
     insert into public.program_offers (program_id, title, periods, price_mxn, access_months) select id, 'Bloque ${slug}', 1, 998, 3 from public.programs where slug = '${slug}';
     insert into public.workout_templates (program_id, environment, level, title, cover_weeks, is_published)
       select id, 'home', null, 'Casa ${slug}', 4, true from public.programs where slug = '${slug}';
     ${
       gym === "none"
         ? ""
         : `insert into public.workout_templates (program_id, environment, level, title, cover_weeks, is_published)
              select id, 'gym', null, 'Gimnasio ${slug}', 4, ${gym === "published"} from public.programs where slug = '${slug}';`
     }
     insert into public.block_templates (block_id, workout_template_id, week_offset)
       select b.id, t.id, 0 from public.blocks b join public.programs p on p.id = b.program_id join public.workout_templates t on t.program_id = p.id where p.slug = '${slug}';
     insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
       select t.id, 1, 4, n, case t.environment when 'home' then 'Día ' || n || ' casa' else 'Día ' || n || ' gimnasio' end
       from public.workout_templates t join public.programs p on p.id = t.program_id, generate_series(1, 2) n where p.slug = '${slug}';
     ${weekRows}
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
       select id, 'strength', '${environment}', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     ${
       bought
         ? `insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
              select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1 from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
            insert into public.program_positions (user_id, program_id, block_position, week)
              select u.id, p.id, ${position[0]}, ${position[1]} from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
            insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
              select u.id, en.id, d.id, ${position[0]}, ${position[1]}, d.day_index, now(), now(), gen_random_uuid()
              from auth.users u join public.enrollments en on en.user_id = u.id
              join public.programs p on p.id = en.program_id and p.slug = '${slug}'
              join public.workout_templates t on t.program_id = p.id and t.environment = 'home'
              join public.workout_days d on d.workout_template_id = t.id and d.day_index <= ${completed}
              where u.email = :'email';`
         : ""
     }
     select p.id || ',' || b.id || ',' || t.id from public.programs p join public.blocks b on b.program_id = p.id
       join public.workout_templates t on t.program_id = p.id and t.environment = 'home' where p.slug = '${slug}';`,
    email,
  ).trim().split("\n").pop()!;
  const [programId, blockId, homeId] = out.split(",") as [string, string, string];
  return { slug, title, programId, blockId, homeId };
}

const position = (email: string) =>
  runSqlForEmail(`select block_position || ':' || week from public.program_positions pp join auth.users u on u.id = pp.user_id where u.email = :'email';`, email).trim();

async function student(page: Page, label: string, options?: Seed) {
  const email = uniqueEmail(label);
  await createUserWithPassword(email, PASSWORD);
  const program = seed(email, options);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  return { email, ...program };
}

test("a buyer trains week 1; week 2 is not published: next week says it opens soon and she stays on week 1", async ({ page }) => {
  const { email, programId } = await student(page, "pub-next", { weeks: { 1: true, 2: false }, completed: 2 });
  await expect(page.getByText(/Bloque 1 · Semana 1/i).first()).toBeVisible();
  await expect(page.getByText("¡Semana completada!")).toBeVisible();

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page).toHaveURL(/\/app\/siguiente-semana$/);
  await expect(page.getByRole("heading", { level: 1, name: "La semana 2 se abre pronto." })).toBeVisible();
  // No button to move on, and the database kept her on week 1.
  await expect(page.getByRole("button", { name: /Pasar/ })).toHaveCount(0);
  expect(position(email)).toBe("1:1");

  // The database refuses the move too (the page could be stale or forged).
  expect(() =>
    runSqlForEmail(
      `select id as uid from auth.users where email = :'email' \\gset
       set role authenticated;
       select set_config('request.jwt.claims', json_build_object('sub', :'uid'::text, 'role', 'authenticated')::text, false);
       select * from public.advance_week('${programId}', 1, 1, '{}', null);`,
      email,
    ),
  ).toThrow(/week_not_open:2/);
  expect(position(email)).toBe("1:1");
});

test("a student whose current week was unpublished sees it opens soon, not that her routine is being prepared", async ({ page }) => {
  await student(page, "pub-today", { weeks: { 1: true, 2: false }, position: [1, 2] });
  await expect(page.getByRole("heading", { level: 1, name: "La semana 2 se abre pronto." })).toBeVisible();
  await expect(page.getByText("Tu rutina se está preparando")).toHaveCount(0);
});

test("a gym student whose version is not published is told, and trains the home version with no switch", async ({ page }) => {
  await student(page, "pub-gym", { environment: "gym", gym: "unpublished" });
  await expect(page.getByText("La versión de gimnasio todavía no está publicada. Mientras tanto puedes entrenar la versión en casa.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Día 1 casa/ }).first()).toBeVisible();
  await expect(page.getByText(/gimnasio/i).filter({ hasNotText: "todavía no está publicada" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Versión del entrenamiento" })).toHaveCount(0);
});

test("everything published behaves as before: both versions switch, no notice, and she advances", async ({ page }) => {
  const { email } = await student(page, "pub-all", { environment: "gym", gym: "published", completed: 2 });
  await expect(page.getByText("todavía no está publicada")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Versión del entrenamiento" })).toBeVisible();

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pasar a la semana 2" })).toBeVisible();
  await page.getByRole("button", { name: "Pasar sin check-in" }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 1 · Semana 2/i).first()).toBeVisible();
  expect(position(email)).toBe("1:2");
});

test("the storefront breakdown shows Próximamente for an unpublished week and names no day of an unpublished version", async ({ page }) => {
  const { title } = await student(page, "pub-shop", { environment: "home", gym: "unpublished", weeks: { 1: true, 2: false }, bought: false });
  await page.goto("/app/compra");
  const program = page.getByRole("region", { name: title });
  const block = program.getByRole("listitem").filter({ hasText: "Bloque 1: Fuerza 01" });
  // The first block starts open (odd/tasks/e27-strength-launch.md S3): no click needed.
  const weeks = block.getByRole("list", { name: "Semanas del bloque 1" }).locator(":scope > li");
  await expect(weeks.nth(0)).toContainText("Día 1 · Día 1 casa");
  await expect(weeks.nth(1)).toContainText("Semana 2 · Próximamente");
  await expect(weeks.nth(1)).not.toContainText("Día 1");
  await expect(block.getByText(/gimnasio/)).toHaveCount(0);
});

test("the coach publishes and unpublishes a week and a routine version in the CMS", async ({ page }) => {
  const coach = uniqueEmail("pub-coach");
  await createUserWithPassword(coach, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, coach);
  const { programId, blockId, homeId } = seed(coach, { weeks: { 1: true }, bought: false });
  await signInWithPassword(page, coach, PASSWORD);
  await expect(page).toHaveURL("/app");

  const weekOf = () => runSqlForEmail(`select is_published from public.weeks where block_id = '${blockId}' and position = 1;`, coach).trim();
  const routineOf = () => runSqlForEmail(`select is_published from public.workout_templates where id = '${homeId}';`, coach).trim();

  await page.goto(`/admin/programas/${programId}/bloques/${blockId}`);
  const week = page.getByRole("form", { name: "Semana 1" });
  await expect(week.getByLabel("Semana 1 publicada")).toBeChecked();
  await week.getByLabel("Semana 1 publicada").uncheck();
  await week.getByRole("button", { name: "Guardar semana" }).click();
  await expect(week.getByRole("status")).toHaveText("Guardado.");
  expect(weekOf()).toBe("f");
  await page.reload();
  await expect(page.getByRole("form", { name: "Semana 1" }).getByLabel("Semana 1 publicada")).not.toBeChecked();
  // A week she never saved with the box keeps its default: the other weeks have no row and stay open.
  await page.getByRole("form", { name: "Semana 1" }).getByLabel("Semana 1 publicada").check();
  await page.getByRole("form", { name: "Semana 1" }).getByRole("button", { name: "Guardar semana" }).click();
  await expect(page.getByRole("form", { name: "Semana 1" }).getByRole("status")).toHaveText("Guardado.");
  expect(weekOf()).toBe("t");

  await page.goto(`/admin/programas/${programId}/rutinas/${homeId}`);
  const data = page.getByRole("form", { name: "Datos de la rutina" });
  await expect(data.getByLabel(/^Publicada/)).toBeChecked();
  await data.getByLabel(/^Publicada/).uncheck();
  await data.getByRole("button", { name: "Guardar rutina" }).click();
  await expect(data.getByRole("status")).toHaveText("Guardado.");
  expect(routineOf()).toBe("f");
});
