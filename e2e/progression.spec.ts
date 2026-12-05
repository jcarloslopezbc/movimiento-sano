import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The progression suggestion line on the Today screen (odd/tasks/e6-progression.md S1, S4, S5).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run progression e2e tests");

const PASSWORD = "progresión de prueba 2026";

type Options = { fatigueGate: number | null; weeklyFatigue: number | null };

// A published program whose block 1 uses the single-variable rule (with `fatigueGate`) and a home/basic
// routine: day 1 has Squat (3 sets of 8-12 reps, two completed sessions of 3 sets at 12 reps and 40 kg,
// logged in block 2 so day 1 stays open today) and Plank (no history). The student starts today.
// `weeklyFatigue` adds her weekly check-in with that fatigue.
function seed(email: string, { fatigueGate, weeklyFatigue }: Options) {
  const slug = uniqueEmail("prog").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, kind, duration_weeks, is_published)
                values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true) returning id),
          b1 as (insert into public.blocks (program_id, position, title, progression_rule, fatigue_gate)
                 select id, 1, 'Bloque base', 'single_variable', ${fatigueGate ?? "null"} from p returning id),
          b2 as (insert into public.blocks (program_id, position, title) select id, 2, 'Bloque dos' from p returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b1.id, t.id, 0 from b1, t),
          e1 as (insert into public.exercises (name) values ('Sentadilla ${slug}') returning id),
          e2 as (insert into public.exercises (name) values ('Plancha ${slug}') returning id),
          d1 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 1, 'Pierna en casa' from t returning id)
     select 1;
     -- One statement each, so the exercises keep their order.
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 1, e.id, '[{"reps": 8, "reps_max": 12, "count": 3}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Sentadilla ${slug}';
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 2, e.id, '[{"seconds": 30, "count": 2}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Plancha ${slug}';
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     -- Two completed sessions of day 1 in block 2 (weeks 1 and 2), newest first by completed_at.
     insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
     select u.id, en.id, d.id, 2, w, 1, now() - make_interval(days => 10 - w), now() - make_interval(days => 10 - w), gen_random_uuid()
       from auth.users u
       join public.enrollments en on en.user_id = u.id
       join public.programs p on p.id = en.program_id and p.slug = '${slug}'
       join public.workout_templates t on t.program_id = p.id
       join public.workout_days d on d.workout_template_id = t.id and d.day_index = 1,
       generate_series(1, 2) w
      where u.email = :'email';
     insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, reps, rpe, client_id)
     select s.id, de.id, n, 40, 12, 7, gen_random_uuid()
       from public.workout_sessions s
       join auth.users u on u.id = s.user_id
       join public.workout_days d on d.id = s.workout_day_id
       join public.day_exercises de on de.workout_day_id = d.id and de.position = 1,
       generate_series(1, 3) n
      where u.email = :'email';
     ${
       weeklyFatigue === null
         ? ""
         : `insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones)
     select u.id, en.id, 'week', 1, 1, ${weeklyFatigue}, true, false, '{}'
       from auth.users u join public.enrollments en on en.user_id = u.id where u.email = :'email';`
     }`,
    email,
  );
}

test("with two completed sessions at the top of the range she sees an add-load suggestion, and none for an exercise without history", async ({ page }) => {
  const email = uniqueEmail("prog-carga");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { fatigueGate: null, weeklyFatigue: null });
  await signInWithPassword(page, email, PASSWORD);

  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  const exercises = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  await expect(exercises.nth(0).getByTestId("progression-suggestion")).toContainText("Sugerencia: Sube la carga.");
  await expect(exercises.nth(0).getByTestId("progression-suggestion")).toContainText("42.5 kg");
  // S5: no history, no line. The prescription is untouched (S4).
  await expect(exercises.nth(0)).toContainText("8-12×3");
  await expect(exercises.nth(1)).toContainText("Plancha");
  await expect(exercises.nth(1).getByTestId("progression-suggestion")).toHaveCount(0);
});

test("a weekly fatigue above the block's gate holds the suggestion and says why", async ({ page }) => {
  const email = uniqueEmail("prog-freno");
  await createUserWithPassword(email, PASSWORD);
  seed(email, { fatigueGate: 8, weeklyFatigue: 9 });
  await signInWithPassword(page, email, PASSWORD);

  const exercises = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  const line = exercises.nth(0).getByTestId("progression-suggestion");
  await expect(line).toContainText("Sugerencia: Mantén.");
  await expect(line).toContainText("tu fatiga supera 8/10");
  await expect(exercises.nth(1).getByTestId("progression-suggestion")).toHaveCount(0);
});
