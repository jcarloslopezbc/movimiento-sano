import { expect, test } from "@playwright/test";
import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The next-week button (odd/tasks/e21-week-by-completion.md S3-S7): the week moves only when she
// presses it, done or not; skipped days and her optional reason go to the coach; the check-in is asked
// on the way and can be skipped; after week 4 she moves to the next block only when she bought it.

test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run next-week e2e tests");

const PASSWORD = "siguiente semana 2026";

// A published program with `blocks` blocks of `weeksPerBlock` weeks (4 or 8), each using one home/basic
// routine with `days` days every week. She bought blocks 1..`bought`, answered onboarding and is stored at `position`; `completed`
// days of that week already have a completed session.
function seed(email: string, options: { days: number; completed: number; blocks?: number; bought?: number; position?: [number, number]; weeksPerBlock?: number }) {
  const { days, completed, blocks = 1, bought = blocks, position = [1, 1], weeksPerBlock = 4 } = options;
  const slug = uniqueEmail("nw").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, kind, duration_weeks, is_published, weeks_per_block)
                values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true, ${weeksPerBlock}) returning id),
          b as (insert into public.blocks (program_id, position, title) select p.id, n, 'Bloque ' || n from p, generate_series(1, ${blocks}) n returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', ${weeksPerBlock} from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          d as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                select t.id, 1, ${weeksPerBlock}, n, 'Día ' || n from t, generate_series(1, ${days}) n returning id)
     select count(*) from d;
     insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, ${bought}
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.program_positions (user_id, program_id, block_position, week)
     select u.id, p.id, ${position[0]}, ${position[1]} from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
     select u.id, en.id, d.id, ${position[0]}, ${position[1]}, d.day_index, now(), now(), gen_random_uuid()
       from auth.users u
       join public.enrollments en on en.user_id = u.id
       join public.programs p on p.id = en.program_id and p.slug = '${slug}'
       join public.workout_templates t on t.program_id = p.id
       join public.workout_days d on d.workout_template_id = t.id and d.day_index <= ${completed}
      where u.email = :'email';`,
    email,
  );
}

const position = (email: string) =>
  runSqlForEmail(`select block_position || ':' || week from public.program_positions pp join auth.users u on u.id = pp.user_id where u.email = :'email';`, email).trim();
const advances = (email: string) =>
  runSqlForEmail(
    `select from_block || '.' || from_week || '>' || to_block || '.' || to_week || ' [' || array_to_string(missing_days, ',') || '] ' || coalesce(reason, '-')
       from public.week_advances w join auth.users u on u.id = w.user_id where u.email = :'email' order by w.created_at;`,
    email,
  ).trim();
const checkIns = (email: string) =>
  runSqlForEmail(`select count(*) from public.check_ins c join auth.users u on u.id = c.user_id where u.email = :'email';`, email).trim();

test("a completed week leads Today with the button, and she moves on skipping the check-in", async ({ page }) => {
  const email = uniqueEmail("nw-done");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 2, completed: 2 });
  await signInWithPassword(page, email, PASSWORD);

  // Done, but the week does not move by itself.
  await expect(page.getByText(/Bloque 1 · Semana 1/i).first()).toBeVisible();
  const card = page.getByText("¡Semana completada!");
  await expect(card).toBeVisible();
  expect(position(email)).toBe("1:1");

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page).toHaveURL(/\/app\/siguiente-semana$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pasar a la semana 2" })).toBeVisible();
  // Nothing missing: no reason asked; the check-in is offered.
  await expect(page.getByLabel(/¿Tuviste algún problema\?/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Check-in de la semana" })).toBeVisible();
  await page.getByRole("button", { name: "Pasar sin check-in" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 1 · Semana 2/i).first()).toBeVisible();
  await expect(page.getByText("¡Semana completada!")).toHaveCount(0);
  expect(position(email)).toBe("1:2");
  expect(advances(email)).toBe("1.1>1.2 [] -");
  expect(checkIns(email)).toBe("0");
});

test("with days missing she can still move on, telling her coach why, after answering the check-in", async ({ page }) => {
  const email = uniqueEmail("nw-missing");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 3, completed: 1 });
  await signInWithPassword(page, email, PASSWORD);

  await expect(page.getByText("¡Semana completada!")).toHaveCount(0);
  await expect(page.getByText("¿Quieres avanzar aunque te falten días?")).toBeVisible();
  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();

  await expect(page.getByText("Te faltaron 2 días: día 2 y día 3.")).toBeVisible();
  await page.getByLabel(/¿Tuviste algún problema\?/).fill("Me enfermé de gripa");
  // An incomplete check-in keeps her on the week and keeps her reason.
  await page.getByRole("button", { name: "Guardar check-in y pasar" }).click();
  await expect(page.getByText("Elige tu nivel de fatiga del 1 al 10.")).toBeVisible();
  await expect(page.getByLabel(/¿Tuviste algún problema\?/)).toHaveValue("Me enfermé de gripa");
  expect(position(email)).toBe("1:1");

  await page.getByRole("group", { name: "¿Qué tan cansada terminaste la semana?" }).getByText("4", { exact: true }).click();
  await page.getByRole("group", { name: "¿Sentiste progreso esta semana?" }).getByText("No", { exact: true }).click();
  await page.getByRole("group", { name: "¿Tuviste dolor o molestias?" }).getByText("No", { exact: true }).click();
  await page.getByRole("button", { name: "Guardar check-in y pasar" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 1 · Semana 2/i).first()).toBeVisible();
  expect(advances(email)).toBe("1.1>1.2 [2,3] Me enfermé de gripa");
  expect(
    runSqlForEmail(`select scope || ':' || block_position || '.' || week || ':' || fatigue from public.check_ins c join auth.users u on u.id = c.user_id where u.email = :'email';`, email).trim(),
  ).toBe("week:1.1:4");
});

test("week 4 opens the next block she bought", async ({ page }) => {
  const email = uniqueEmail("nw-block");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 1, completed: 1, blocks: 2, position: [1, 4] });
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByText("En el siguiente paso haces tu cierre del mes: cuéntale a tu coach cómo te fue.")).toBeVisible();

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pasar al bloque 2" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check-in y cierre del mes" })).toBeVisible();
  await page.getByRole("button", { name: "Pasar sin check-in" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 2 · Semana 1/i).first()).toBeVisible();
  expect(position(email)).toBe("2:1");
});

test("after week 4 of her last bought block there is nowhere to go", async ({ page }) => {
  const email = uniqueEmail("nw-end");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 1, completed: 1, blocks: 2, bought: 1, position: [1, 4] });
  await signInWithPassword(page, email, PASSWORD);

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terminaste tus semanas" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Mis programas" })).toBeVisible();
  // Her last week's monthly close-out is still one tap away.
  await page.getByRole("link", { name: "Hacer el cierre del mes" }).click();
  await expect(page).toHaveURL(/\/app\/check-in$/);
  expect(position(email)).toBe("1:4");
  expect(advances(email)).toBe("");
});

// An 8-week block (odd/tasks/e24-block-length.md S2, S4, S5): week 4 closes the month but stays in the
// block, week 5 follows; week 8 closes the month again and opens the next block she bought.
test("in an 8-week block week 4 closes the month and moves on to week 5", async ({ page }) => {
  const email = uniqueEmail("nw-eight");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 1, completed: 1, blocks: 2, position: [1, 4], weeksPerBlock: 8 });
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByText("En el siguiente paso haces tu cierre del mes: cuéntale a tu coach cómo te fue.")).toBeVisible();

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pasar a la semana 5" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check-in y cierre del mes" })).toBeVisible();
  await page.getByRole("button", { name: "Pasar sin check-in" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 1 · Semana 5/i).first()).toBeVisible();
  expect(position(email)).toBe("1:5");
  expect(advances(email)).toBe("1.4>1.5 [] -");

  await page.goto("/app/progreso");
  await page.getByRole("tab", { name: "Mapa de bloques (2)" }).click();
  await expect(page.getByText("Semana 5 de 8 · En curso")).toBeVisible();
});

test("in an 8-week block week 8 closes the month and opens the next block she bought", async ({ page }) => {
  const email = uniqueEmail("nw-eight-end");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { days: 1, completed: 1, blocks: 2, position: [1, 8], weeksPerBlock: 8 });
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByText(/Bloque 1 · Semana 8/i).first()).toBeVisible();

  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pasar al bloque 2" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check-in y cierre del mes" })).toBeVisible();
  await page.getByRole("button", { name: "Pasar sin check-in" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(/Bloque 2 · Semana 1/i).first()).toBeVisible();
  expect(position(email)).toBe("2:1");
});

test("the coach sees why she skipped days and moves her with the selector", async ({ page }) => {
  const student = uniqueEmail("nw-coached");
  await createUserWithPassword(student, PASSWORD);
  seed(student, { days: 3, completed: 1, blocks: 2, position: [1, 2] });
  runSqlForEmail(
    `insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, missing_days, reason, kind, advanced_by)
     select pp.user_id, pp.program_id, 1, 1, 1, 2, '{2,3}', 'Me enfermé de gripa', 'student', pp.user_id
       from public.program_positions pp join auth.users u on u.id = pp.user_id where u.email = :'email';`,
    student,
  );
  const coach = uniqueEmail("nw-coach");
  await createUserWithPassword(coach, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, coach);
  await signInWithPassword(page, coach, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/admin/inscripciones");
  const row = page.getByRole("listitem").filter({ hasText: student });
  await expect(row.getByRole("paragraph").filter({ hasText: student })).toContainText("· bloque 1 · semana 2");
  await expect(row.getByText("Avanzó de bloque 1 · semana 1 a bloque 1 · semana 2 · le faltaron los días 2, 3 · “Me enfermé de gripa”", { exact: false })).toBeVisible();

  await row.getByText(`Editar inscripción de ${student}`).click();
  const form = row.getByRole("form", { name: `Mover a ${student}` });
  await form.getByLabel("Bloque").selectOption("2");
  await form.getByLabel("Semana").selectOption("3");
  await form.getByRole("button", { name: "Mover" }).click();
  await expect(form.getByText("Movida al bloque 2, semana 3.")).toBeVisible();
  expect(position(student)).toBe("2:3");
  await expect(row.getByRole("list", { name: "Avances de semana" })).toContainText("Movida por coach de bloque 1 · semana 2 a bloque 2 · semana 3");
});
