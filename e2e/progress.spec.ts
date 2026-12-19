import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The progress screen (odd/tasks/e8-progress.md S1-S6).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run progress e2e tests");

const PASSWORD = "progreso de prueba 2026";

// Noon, Mexico City time, `days` days ago: far from midnight so the date bucket is stable.
const ago = (days: number) =>
  `((date_trunc('day', now() at time zone 'America/Mexico_City') - interval '${days} days' + interval '12 hours') at time zone 'America/Mexico_City')`;

function answerOnboarding(email: string) {
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

// A program of 12 blocks; she bought blocks 1-3, started 35 days ago and is on block 2, week 2 (stored,
// odd/tasks/e21-week-by-completion.md S2), so block 3 opens when she finishes block 2. The routine prescribes day 1 (squat) and day 2 (press) in
// every week. Block 1: 6 of 8 days done. Block 2: 3 days done (adherence 3 of the 4 elapsed).
// Squat sets: 60 x 10 (30 days ago, block 1), 50 x 8 (20 days ago), 55 x 10 (3 days ago).
// Press set: 20 x 12 (13 days ago, block 2).
function enrollWithHistory(email: string): string {
  const slug = uniqueEmail("prg").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, kind, duration_weeks, is_published)
                values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true) returning id),
          b as (insert into public.blocks (program_id, position, title)
                select p.id, n, 'Título del bloque ' || n from p, generate_series(1, 12) n returning id, position),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset)
                select b.id, t.id, 0 from b, t where b.position <= 3),
          e1 as (insert into public.exercises (name) values ('Sentadilla ${slug}') returning id),
          e2 as (insert into public.exercises (name) values ('Press ${slug}') returning id),
          d1 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 1, 'Pierna' from t returning id),
          d2 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 2, 'Empuje' from t returning id),
          de1 as (insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
                  select d1.id, 1, e1.id, '[{"reps": 10, "count": 1}]'::jsonb from d1, e1),
          de2 as (insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
                  select d2.id, 1, e2.id, '[{"reps": 10, "count": 1}]'::jsonb from d2, e2)
     select 1;
     insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date - 35, 'manual', 1, 3
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.program_positions (user_id, program_id, block_position, week)
     select u.id, p.id, 2, 2 from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
     select u.id, en.id, d.id, v.b, v.w, v.d, ${ago(0)} - make_interval(days => v.ago), ${ago(0)} - make_interval(days => v.ago), gen_random_uuid()
       from (values (1,1,1,30),(1,1,2,29),(1,2,1,28),(1,2,2,27),(1,3,1,26),(1,3,2,25),(2,1,1,20),(2,1,2,13),(2,2,1,3)) v(b,w,d,ago)
       join auth.users u on u.email = :'email'
       join public.enrollments en on en.user_id = u.id
       join public.programs p on p.id = en.program_id and p.slug = '${slug}'
       join public.workout_templates t on t.program_id = p.id
       join public.workout_days d on d.workout_template_id = t.id and d.day_index = v.d;
     insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, reps, client_id)
     select s.id, de.id, 1, v.kg, v.reps, gen_random_uuid()
       from (values (1,1,1,60,10),(2,1,1,50,8),(2,2,1,55,10),(2,1,2,20,12)) v(b,w,d,kg,reps)
       join auth.users u on u.email = :'email'
       join public.workout_sessions s on s.user_id = u.id and s.block_position = v.b and s.week = v.w and s.day_index = v.d
       join public.day_exercises de on de.workout_day_id = s.workout_day_id;`,
    email,
  );
  return slug;
}

// odd/tasks/routine-all-levels.md S2: a routine for every level counts for her adherence.
test("a routine for every level counts for the adherence of a basic student", async ({ page }) => {
  const email = uniqueEmail("progreso-todos");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  const slug = enrollWithHistory(email);
  runSqlForEmail(`update public.workout_templates set level = null where title = 'Casa básico ${slug}';`, "");
  await signInWithPassword(page, email, PASSWORD);

  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Progreso" }).click();
  await expect(page).toHaveURL(/\/app\/progreso$/);
  const adherence = page.getByRole("region", { name: "Adherencia del bloque" });
  await expect(adherence.getByText("75%")).toBeVisible();
  await expect(adherence.getByText("3/4 sesiones")).toBeVisible();
});

test("a student sees her adherence, records, load chart and block map", async ({ page }) => {
  const email = uniqueEmail("progreso");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  const slug = enrollWithHistory(email);
  await signInWithPassword(page, email, PASSWORD);

  // The bottom navigation reaches the screen.
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Progreso" }).click();
  await expect(page).toHaveURL(/\/app\/progreso$/);
  // The header names her own program, not a fixed one (the app sells several programs).
  await expect(page.getByText(`Programa ${slug} · Bloque 2 en curso`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Mi progreso" })).toBeVisible();

  // KPIs: 3 of the 4 days elapsed in the block; 2 records, 1 reached in this block.
  const adherence = page.getByRole("region", { name: "Adherencia del bloque" });
  await expect(adherence.getByText("75%")).toBeVisible();
  await expect(adherence.getByText("3/4 sesiones")).toBeVisible();
  const records = page.getByRole("region", { name: "Récords personales" });
  await expect(records.getByText("2 PRs")).toBeVisible();
  await expect(records.getByText("En este bloque 1")).toBeVisible();

  // Chart: the first exercise (alphabetical) is the press; its record and table follow the select.
  const select = page.getByLabel("Ejercicio", { exact: true });
  await expect(select).toHaveValue(/.+/);
  await expect(select.locator("option")).toHaveText([`Press ${slug}`, `Sentadilla ${slug}`]);
  const pr = page.getByRole("region", { name: "Mejor marca (PR)" });
  await expect(pr.getByText("20 kg × 12")).toBeVisible();
  const table = page.getByRole("table", { name: "Carga máxima por semana" });
  await expect(table.getByRole("row")).toHaveCount(2); // header + 1 week

  await select.selectOption({ label: `Sentadilla ${slug}` });
  await expect(pr.getByText("60 kg × 10")).toBeVisible();
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("60 kg");
  await expect(rows.nth(2)).toContainText("50 kg");
  await expect(rows.nth(3)).toContainText("55 kg");
  await expect(page.getByRole("img", { name: /Sentadilla/ })).toBeVisible();

  // Block map.
  await page.getByRole("tab", { name: "Mapa de bloques (12)" }).click();
  const blocks = page.getByRole("list", { name: "Bloques del programa" }).getByRole("listitem");
  const first = blocks.filter({ hasText: "Título del bloque 1" }).first();
  await expect(first.getByText("Completado")).toBeVisible();
  await expect(first.getByText("6/8 sesiones")).toBeVisible();
  const current = blocks.filter({ hasText: "Título del bloque 2" }).first();
  await expect(current.getByText("Semana 2 de 4 · En curso")).toBeVisible();
  await expect(current.getByText("Actual")).toBeVisible();
  const locked = blocks.filter({ hasText: "Título del bloque 3" }).first();
  await expect(locked.getByText("Se abre al terminar el bloque 2")).toBeVisible();
  const buy = page.getByRole("link", { name: "Comprar más bloques" });
  await expect(buy).toHaveAttribute("href", "/app/compra");
  await expect(page.getByText("Título del bloque 4")).toHaveCount(0);

  // Tabs answer to the keyboard.
  await page.getByRole("tab", { name: "Mapa de bloques (12)" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Resumen y marcas" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Resumen y marcas" })).toHaveAttribute("aria-selected", "true");
});

test("a student without a program is told so and sent to the purchase", async ({ page }) => {
  const email = uniqueEmail("progreso-vacio");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/progreso");
  await expect(page.getByRole("heading", { level: 1, name: "Mi progreso" })).toBeVisible();
  await expect(page.getByText("Aún no tienes un programa")).toBeVisible();
  await expect(page.getByRole("link", { name: "Comprar un programa" })).toHaveAttribute("href", "/app/compra");
});
