import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Access by progress (odd/tasks/e27-strength-launch.md S7): a program sold by progress has no expiry; she logs
// until she completes the last week she bought, then it is read-only (routine, history and progress stay);
// buying the next block reopens logging from its first week. A program sold by months logs as before.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run access-by-progress e2e tests");

const PASSWORD = "acceso por avance 2026";

// A two-block program (4 weeks each) with an offer per block. She bought block 1 only, is on its last week
// and has one completed session with a set (60 kg x 10) in week 3, so her history has something to show.
function seed(email: string, mode: "months" | "progress"): string {
  const slug = uniqueEmail("avance").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, duration_weeks, is_published, months_per_period, weeks_per_block, access_mode)
                values ('${slug}', 'Programa ${slug}', 8, true, 1, 4, '${mode}') returning id),
          b as (insert into public.blocks (program_id, position, title) select p.id, n, 'Bloque ' || n from p, generate_series(1, 2) n returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          e1 as (insert into public.exercises (name) values ('Sentadilla ${slug}') returning id),
          d1 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 1, 'Pierna en casa' from t returning id),
          de1 as (insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
                  select d1.id, 1, e1.id, '[{"reps": 10, "count": 1}]'::jsonb from d1, e1),
          o as (insert into public.program_offers (program_id, title, periods, price_mxn, access_months) select id, 'Un bloque', 1, 998, 2 from p)
     select 1;
     insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date,
            case when '${mode}' = 'progress' then null else (now() at time zone 'America/Mexico_City')::date + 60 end, 'manual', 1, 1
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.program_positions (user_id, program_id, block_position, week)
     select u.id, p.id, 1, 4 from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     with s as (
       insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
       select u.id, en.id, d.id, 1, 3, 1, now() - interval '7 days', now() - interval '7 days', gen_random_uuid()
         from auth.users u
         join public.enrollments en on en.user_id = u.id
         join public.programs p on p.id = en.program_id and p.slug = '${slug}'
         join public.workout_templates t on t.program_id = p.id
         join public.workout_days d on d.workout_template_id = t.id
        where u.email = :'email'
       returning id)
     insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, reps, client_id)
     select s.id, de.id, 1, 60, 10, gen_random_uuid() from s, public.day_exercises de
       join public.workout_days d on d.id = de.workout_day_id
       join public.workout_templates t on t.id = d.workout_template_id and t.program_id = (select id from public.programs where slug = '${slug}');`,
    email,
  );
  return slug;
}

const finishedOn = (email: string) =>
  runSqlForEmail(`select coalesce(finished_on::text, 'open') from public.enrollments e join auth.users u on u.id = e.user_id where u.email = :'email' and e.block_from = 1;`, email).trim();

test("finishing the last week of what she bought makes the program read-only, and buying the next block reopens logging", async ({ page }) => {
  const email = uniqueEmail("avance-fin");
  await createUserWithPassword(email, PASSWORD);
  const slug = seed(email, "progress");
  await signInWithPassword(page, email, PASSWORD);

  // Her last week: she still logs.
  await expect(page.getByText(/Bloque 1 · Semana 4/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar serie" }).first()).toBeVisible();
  expect(finishedOn(email)).toBe("open");

  // The next-week step finishes it (nowhere else to go).
  await page.getByRole("link", { name: "Pasar a la siguiente semana" }).first().click();
  await expect(page).toHaveURL(/\/app\/siguiente-semana$/);
  await expect(page.getByRole("heading", { level: 1, name: "Terminar lo que compraste" })).toBeVisible();
  await page.getByRole("button", { name: /^Terminar( sin check-in)?$/ }).click();

  // Read-only Today: the routine, no inputs, the card.
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { name: "Terminaste el bloque 1." })).toBeVisible();
  await expect(page.getByText("Puedes consultar tus rutinas y tu progreso.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.getByText(`Sentadilla ${slug}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar serie" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Finalizar sesión" })).toHaveCount(0);
  await expect(page.getByText("¡Semana completada!")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Comprar el siguiente bloque" })).toBeVisible();
  expect(finishedOn(email)).not.toBe("open");

  // Her history and progress stay readable.
  await page.getByRole("link", { name: "Ver mi progreso" }).click();
  await expect(page).toHaveURL(/\/app\/progreso$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mi progreso" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Mejor marca (PR)" }).getByText("60 kg × 10")).toBeVisible();

  // Buying the next block: logging reopens from its first week.
  runSqlForEmail(
    `select public.record_checkout('cs_avance_' || gen_random_uuid(), (select id from auth.users where email = :'email'),
            (select o.id from public.program_offers o join public.programs p on p.id = o.program_id where p.slug = '${slug}'), 998, true);`,
    email,
  );
  await page.goto("/app");
  await expect(page.getByText(/Bloque 2 · Semana 1/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar serie" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Terminaste/ })).toHaveCount(0);
});

test("a program sold by months logs after its last week exactly as before", async ({ page }) => {
  const email = uniqueEmail("avance-meses");
  await createUserWithPassword(email, PASSWORD);
  seed(email, "months");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("button", { name: "Guardar serie" }).first()).toBeVisible();

  await page.goto("/app/siguiente-semana");
  await expect(page.getByRole("heading", { level: 1, name: "Terminaste tus semanas" })).toBeVisible();
  await page.goto("/app");
  await expect(page.getByRole("button", { name: "Guardar serie" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Terminaste/ })).toHaveCount(0);
  expect(finishedOn(email)).toBe("open");
});
