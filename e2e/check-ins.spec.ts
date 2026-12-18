import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The weekly check-in screen and the suggested library video. Today no longer prompts for it: the
// check-in is asked by the next-week button (odd/tasks/e21-week-by-completion.md S6, e2e/next-week.spec.ts).
// (odd/tasks/e7-check-ins.md S3).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run check-in e2e tests");

const PASSWORD = "check-in de prueba 2026";

// A published program whose block 1 uses a home/basic routine with one day per entry of `days`
// (day 1, day 2...). The student starts today (week 1 of block 1) and has an answered onboarding.
// `completedDays` of them already have a completed session. A library item of the zone Ankle
// ("Tobillo") with its own video is added for the suggested video.
function seed(email: string, days: number, completedDays: number, { libraryItem = false } = {}) {
  const slug = uniqueEmail("ci").split("@")[0]!.toLowerCase();
  const libraryVideo = randomUUID();
  // Only the test that checks the suggested video adds one: two tests moving their own item to the
  // top of the shared library in parallel made each other's suggestion win.
  const libraryItemSql = `
     with lv as (insert into public.videos (provider, provider_id, title) values ('bunny', '${libraryVideo}', 'Tobillo ${slug}') returning id),
          li as (insert into public.library_items (video_id, body_zones) select lv.id, array['tobillo'] from lv returning id)
     insert into public.library_item_categories (library_item_id, category_id)
     select li.id, (select id from public.library_categories where name = 'Hipopresivos') from li;
     -- New links go last in their category; put this one first so leftovers of other runs never win.
     update public.library_item_categories set position = (
       select min(position) - 1 from public.library_item_categories
       where category_id = (select id from public.library_categories where name = 'Hipopresivos'))
     where library_item_id = (select li.id from public.library_items li join public.videos v on v.id = li.video_id where v.provider_id = '${libraryVideo}')
       and category_id = (select id from public.library_categories where name = 'Hipopresivos');`;
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, kind, duration_weeks, is_published)
                values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true) returning id),
          b as (insert into public.blocks (program_id, position, title) select id, 1, 'Bloque base' from p returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          d as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                select t.id, 1, 4, n, 'Día ' || n from t, generate_series(1, ${days}) n returning id, day_index)
     select count(*) from d;
     ${libraryItem ? libraryItemSql : ""}
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
     insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, started_at, completed_at, client_id)
     select u.id, en.id, d.id, 1, 1, d.day_index, now(), now(), gen_random_uuid()
       from auth.users u
       join public.enrollments en on en.user_id = u.id
       join public.programs p on p.id = en.program_id and p.slug = '${slug}'
       join public.workout_templates t on t.program_id = p.id
       join public.workout_days d on d.workout_template_id = t.id and d.day_index <= ${completedDays}
      where u.email = :'email';`,
    email,
  );
  return slug;
}

test("mid-week Today shows her workout and no check-in prompt", async ({ page }) => {
  const email = uniqueEmail("ci-mid");
  await createUserWithPassword(email, PASSWORD);
  seed(email, 2, 1);
  await signInWithPassword(page, email, PASSWORD);

  await expect(page).toHaveURL("/app");
  // Existing Today behavior still holds: the day she is on and the main navigation.
  await expect(page.getByRole("heading", { level: 1, name: "Día 2" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Check-in semanal" })).toHaveCount(0);
});

test("she completes the week, answers the check-in, sees the suggested video and edits it", async ({ page }) => {
  const email = uniqueEmail("ci-semana");
  await createUserWithPassword(email, PASSWORD);
  const slug = seed(email, 2, 2, { libraryItem: true });
  await signInWithPassword(page, email, PASSWORD);

  // Every day is completed: Today leads with the next-week button, not a separate check-in prompt.
  await expect(page.getByRole("heading", { name: "¡Semana completada!" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Check-in semanal" })).toHaveCount(0);
  // The card reminds her that the next step includes her check-in, while it is unanswered.
  const reminder = page.getByText("En el siguiente paso haces tu check-in: cuéntale a tu coach cómo te fue.");
  await expect(reminder).toBeVisible();
  await page.goto("/app/check-in");
  await expect(page.getByRole("heading", { level: 1, name: "Check-in semanal" })).toBeVisible();

  // Fatigue, progress and pain are required.
  await page.getByRole("button", { name: "Guardar check-in" }).click();
  await expect(page.getByText("Elige tu nivel de fatiga del 1 al 10.")).toBeVisible();
  await expect(page.getByText("Cuéntanos si sentiste progreso.")).toBeVisible();
  await expect(page.getByText("Cuéntanos si tuviste dolor.")).toBeVisible();

  // Pain needs zones.
  await page.getByRole("group", { name: "¿Qué tan cansada terminaste la semana?" }).getByText("8", { exact: true }).click();
  await page.getByRole("group", { name: "¿Sentiste progreso esta semana?" }).getByText("Sí", { exact: true }).click();
  await page.getByRole("group", { name: "¿Tuviste dolor o molestias?" }).getByText("Sí", { exact: true }).click();
  await page.getByRole("button", { name: "Guardar check-in" }).click();
  await expect(page.getByText("Elige al menos una zona con dolor.")).toBeVisible();

  // Saved: thanks and the first library video of the reported zone.
  await page.getByText("Tobillo", { exact: true }).click();
  await page.getByLabel("Notas para tu coach").fill("Me molestó al bajar escaleras");
  await page.getByRole("button", { name: "Guardar check-in" }).click();
  await expect(page).toHaveURL(/\/app\/check-in\?listo=1$/);
  await expect(page.getByRole("heading", { name: "¡Gracias por tu check-in!" })).toBeVisible();
  const suggested = page.getByRole("region", { name: "Video sugerido" });
  await expect(suggested.getByText(`Tobillo ${slug}`)).toBeVisible();
  await expect(suggested.locator("iframe")).toBeVisible();

  expect(runSqlForEmail(`select scope || ':' || fatigue || ':' || pain || ':' || array_to_string(pain_zones, ',') from public.check_ins c join auth.users u on u.id = c.user_id where u.email = :'email';`, email).trim()).toBe(
    "week:8:true:Tobillo",
  );
  // The pain also opened the coach's alert (T1).
  expect(runSqlForEmail(`select count(*) from public.alerts a join auth.users u on u.id = a.user_id where u.email = :'email' and a.kind = 'pain_reported';`, email).trim()).toBe("1");

  // Today never asks; she can still edit this week's check-in.
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "¡Semana completada!" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Check-in semanal" })).toHaveCount(0);
  await expect(reminder).toHaveCount(0);
  await page.goto("/app/check-in");
  await expect(page.getByLabel("Notas para tu coach")).toHaveValue("Me molestó al bajar escaleras");
  await page.getByRole("group", { name: "¿Tuviste dolor o molestias?" }).getByText("No", { exact: true }).click();
  await page.getByRole("button", { name: "Actualizar check-in" }).click();
  await expect(page.getByRole("heading", { name: "¡Gracias por tu check-in!" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Video sugerido" })).toHaveCount(0);
  expect(runSqlForEmail(`select count(*) || ':' || bool_or(pain)::text from public.check_ins c join auth.users u on u.id = c.user_id where u.email = :'email';`, email).trim()).toBe("1:false");
});
