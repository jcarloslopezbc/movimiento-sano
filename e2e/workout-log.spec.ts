import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Set logging (odd/tasks/e5-workout-session.md S3).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run workout log e2e tests");

const PASSWORD = "registro de prueba 2026";

// A home/basic routine: day 1 has a squat (2 sets of 10) and a plank (1 set of 30 s), day 2 reuses
// the squat, so her day 1 sets prefill day 2. She starts today.
function enrollWithTwoDays(email: string) {
  const slug = uniqueEmail("reg").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, duration_weeks, is_published)
                values ('${slug}', 'Programa ${slug}', 48, true) returning id),
          b as (insert into public.blocks (program_id, position, title) select id, 1, 'Bloque base' from p returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          e1 as (insert into public.exercises (name) values ('Sentadilla ${slug}') returning id),
          e2 as (insert into public.exercises (name) values ('Plancha ${slug}') returning id),
          d1 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 1, 'Pierna en casa' from t returning id),
          d2 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 2, 'Core en casa' from t returning id)
     select 1;
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 1, e.id, '[{"reps": 10, "count": 2}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Sentadilla ${slug}';
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 2, e.id, '[{"seconds": 30, "count": 1}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Plancha ${slug}';
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 1, e.id, '[{"reps": 8, "count": 2}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 2 and e.name = 'Sentadilla ${slug}';
     with p as (select id from public.programs where slug = '${slug}')
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, p where u.email = :'email';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

function countSets(email: string): number {
  return Number(
    runSqlForEmail(
      `select count(*) from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`,
      email,
    ).trim(),
  );
}

test("a student logs her sets, finds them after a reload, finishes the day and gets them prefilled next time", async ({ page }) => {
  const email = uniqueEmail("registro");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);

  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  const exercises = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  const squat = exercises.nth(0);
  const plank = exercises.nth(1);

  // A set with nothing in it is refused.
  await squat.getByRole("group", { name: "Serie 1" }).getByRole("button", { name: "Guardar serie" }).click();
  await expect(squat.getByRole("alert")).toHaveText("Revisa los datos de la serie.");

  const first = squat.getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByLabel("RPE").fill("7");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada")).toBeVisible();

  const second = squat.getByRole("group", { name: "Serie 2" });
  await second.getByLabel("Peso (kg)").fill("42.5");
  await second.getByLabel("Repeticiones").fill("8");
  await second.getByRole("button", { name: "Guardar serie" }).click();
  await expect(second.getByText("Guardada")).toBeVisible();

  // The timed exercise logs seconds.
  const hold = plank.getByRole("group", { name: "Serie 1" });
  await expect(hold.getByText("Meta 30 s")).toBeVisible();
  await hold.getByLabel("Segundos").fill("35");
  await hold.getByRole("button", { name: "Guardar serie" }).click();
  await expect(hold.getByText("Guardada")).toBeVisible();
  expect(countSets(email)).toBe(3);

  // After a reload her sets are there, saved.
  await page.reload();
  const reloaded = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  await expect(reloaded.nth(0).getByRole("group", { name: "Serie 1" }).getByLabel("Peso (kg)")).toHaveValue("40");
  await expect(reloaded.nth(0).getByRole("group", { name: "Serie 1" }).getByLabel("RPE")).toHaveValue("7");
  await expect(reloaded.nth(0).getByRole("group", { name: "Serie 1" }).getByText("Guardada")).toBeVisible();
  await expect(reloaded.nth(0).getByRole("group", { name: "Serie 2" }).getByLabel("Repeticiones")).toHaveValue("8");
  await expect(reloaded.nth(1).getByRole("group", { name: "Serie 1" }).getByLabel("Segundos")).toHaveValue("35");

  // Editing a saved set updates it: no second row.
  const edited = reloaded.nth(0).getByRole("group", { name: "Serie 1" });
  await edited.getByLabel("Peso (kg)").fill("45");
  await expect(edited.getByText("Guardada")).toHaveCount(0);
  await edited.getByRole("button", { name: "Guardar serie" }).click();
  await expect(edited.getByText("Guardada")).toBeVisible();
  expect(countSets(email)).toBe(3);

  // Finishing completes day 1, makes day 2 today, and keeps her on day 1 for its diary
  // (odd/tasks/e14-wix-parity.md S3).
  await page.getByRole("button", { name: "Finalizar sesión" }).click();
  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await expect(days.getByRole("link", { name: "Día 1 · Completado" })).toHaveAttribute("aria-current", "page");
  await expect(days.getByRole("link", { name: "Día 2 · hoy" })).toBeVisible();
  // Until she writes it, the diary is open and says it is missing; once saved it folds into a summary.
  const diary = page.getByRole("form", { name: "Diario de la sesión" });
  await expect(diary.getByText("Te falta tu diario. Tu coach puede leerlo.")).toBeVisible();
  await diary.getByLabel("¿Cómo te sentiste?").fill("Con energía");
  await diary.getByLabel("¿En qué tienes que mejorar?").fill("Bajar más lento");
  await diary.getByText("8", { exact: true }).click();
  await diary.getByRole("button", { name: "Guardar diario" }).click();
  const summary = page.getByRole("region", { name: "Diario de la sesión" });
  await expect(summary.getByRole("status")).toHaveText("Diario guardado. Tu coach puede leerlo.");
  await expect(diary).toHaveCount(0);
  await expect(summary).toContainText("RPE de la sesión8 de 10");
  await expect(summary).toContainText("¿Cómo te sentiste?Con energía");
  await expect(summary).toContainText("¿En qué tienes que mejorar?Bajar más lento");
  expect(runSqlForEmail(`select feeling || '|' || to_improve || '|' || session_rpe from public.workout_sessions s join auth.users u on u.id = s.user_id where u.email = :'email' and s.completed_at is not null;`, email)).toBe("Con energía|Bajar más lento|8.0");
  await page.reload();
  await expect(summary).toContainText("¿Cómo te sentiste?Con energía");
  await expect(diary).toHaveCount(0);

  // Editing opens the form with what she wrote; cancelling folds it back unchanged.
  await summary.getByRole("button", { name: "Editar diario" }).click();
  await expect(diary.getByLabel("¿Cómo te sentiste?")).toHaveValue("Con energía");
  await expect(diary.getByRole("radio", { name: "8" })).toBeChecked();
  await expect(diary.getByText("Te falta tu diario")).toHaveCount(0);
  await diary.getByRole("button", { name: "Cancelar" }).click();
  await expect(summary).toContainText("RPE de la sesión8 de 10");
  await summary.getByRole("button", { name: "Editar diario" }).click();
  await diary.getByText("6", { exact: true }).click();
  await diary.getByRole("button", { name: "Guardar diario" }).click();
  await expect(summary).toContainText("RPE de la sesión6 de 10");
  expect(runSqlForEmail(`select session_rpe from public.workout_sessions s join auth.users u on u.id = s.user_id where u.email = :'email' and s.completed_at is not null;`, email)).toBe("6.0");

  // A save the server refuses keeps the form open with the reason.
  await summary.getByRole("button", { name: "Editar diario" }).click();
  await diary.getByLabel("¿Cómo te sentiste?").evaluate((field) => field.removeAttribute("maxlength"));
  await diary.getByLabel("¿Cómo te sentiste?").fill("x".repeat(1001));
  await diary.getByRole("button", { name: "Guardar diario" }).click();
  await expect(diary.getByRole("alert")).toHaveText("Escribe al menos una respuesta (máximo 1000 caracteres) o elige tu RPE.");
  await diary.getByRole("button", { name: "Cancelar" }).click();
  await expect(summary).toContainText("¿Cómo te sentiste?Con energía");

  await days.getByRole("link", { name: "Día 2 · hoy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();

  // Day 2 reuses the squat: her latest squat values come prefilled, not yet saved.
  const next = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await expect(next.getByLabel("Peso (kg)")).toHaveValue("45");
  await expect(next.getByLabel("Repeticiones")).toHaveValue("10");
  await expect(next.getByText("Guardada")).toHaveCount(0);

  // The finished day stays completed and offers no more logging.
  await days.getByRole("link", { name: "Día 1 · Completado" }).click();
  await expect(page.getByText("Completado. ¡Buen trabajo!")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar serie" })).toHaveCount(0);
});

// Online, the finish is sent right away: while the server answers, she is not told she is offline.
test("finishing online does not say she is offline while the finish is being sent", async ({ page }) => {
  const email = uniqueEmail("finish-online");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  // Holds the finish request until the screen was checked, as a slow network would.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let requested!: () => void;
  const sent = new Promise<void>((resolve) => (requested = resolve));
  await page.route("**/app**", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
    requested();
    await released;
    await route.fallback();
  });

  await page.getByRole("button", { name: "Finalizar sesión" }).click();
  await sent;
  await page.waitForTimeout(500);
  await expect(page.getByText("Sin conexión: tu sesión se marcará como completada en cuanto vuelva la conexión.")).toHaveCount(0);
  release();

  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await expect(days.getByRole("link", { name: "Día 1 · Completado" })).toBeVisible();
  await expect(page.getByText("Sin conexión: tu sesión se marcará como completada en cuanto vuelva la conexión.")).toHaveCount(0);
});

// Online, a set is sent right away: while the server answers, it is not shown as waiting on the phone.
test("saving a set online does not show it as waiting on the phone while it is being sent", async ({ page }) => {
  const email = uniqueEmail("set-online");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  // Holds the set request until the screen was checked, as a slow network would.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let requested!: () => void;
  const sent = new Promise<void>((resolve) => (requested = resolve));
  await page.route("**/app**", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
    requested();
    await released;
    await route.fallback();
  });

  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await sent;
  await page.waitForTimeout(500);
  await expect(first.getByText("Guardada en el teléfono")).toHaveCount(0);
  release();
  await expect(first.getByText("Guardada", { exact: true })).toBeVisible();
  await expect(first.getByText("Guardada en el teléfono")).toHaveCount(0);
});

// Offline logging (odd/tasks/e5-workout-session.md S5): with the screen open and no network, sets and
// the finish stay on the phone and reach the server once, in order, when the network returns.
test("without network her sets and the finish wait on the phone and are sent once when it returns", async ({ page, context }) => {
  const email = uniqueEmail("offline");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  const status = page.getByRole("status").filter({ hasText: /Sincronizado|Sin conexión|Enviando/ });
  await expect(status).toHaveText("Sincronizado");

  await context.setOffline(true);
  await expect(status).toHaveText("Sin conexión");
  const squat = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0);
  const first = squat.getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();
  // Saved again with new values while still offline: one set, the latest values.
  await first.getByLabel("Peso (kg)").fill("42");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();
  await expect(status).toHaveText("Sin conexión · Guardado en el teléfono");
  await page.getByRole("button", { name: "Finalizar sesión" }).click();
  await expect(page.getByText("Sin conexión: tu sesión se marcará como completada en cuanto vuelva la conexión.")).toBeVisible();
  expect(countSets(email)).toBe(0);

  await first.getByLabel("RPE").fill("8");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  await context.setOffline(false);
  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await expect(days.getByRole("link", { name: "Día 1 · Completado" })).toBeVisible({ timeout: 30_000 });
  expect(countSets(email)).toBe(1);
  expect(runSqlForEmail(`select weight_kg || ' ' || rpe from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim()).toBe("42.00 8.0");

  // Signing out needs the network: offline nothing is wiped and she stays on her account screen.
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("link", { name: "Cuenta" }).click();
  await expect(page).toHaveURL("/app/cuenta");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Necesitas conexión para cerrar sesión" })).toBeVisible();
  await expect(page).toHaveURL("/app/cuenta");
  await context.setOffline(false);

  // Sign-out wipes the queue on this phone.
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  const databases = await page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name));
  expect(databases).not.toContain("movimiento-sano");
});

// Signing out from the account screen, where the Today screen is not open, still sends the sets
// left on the phone before wiping them.
test("signing out from the account screen sends the sets left on the phone first", async ({ page, context }) => {
  const email = uniqueEmail("salida");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  // The server cannot be reached for saves: the set waits on the phone.
  const blockActions = (route: import("@playwright/test").Route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue();
  await page.route("**/app**", blockActions);
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("35");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  await page.goto("/app/cuenta");
  await page.unroute("**/app**", blockActions);
  expect(countSets(email)).toBe(0);

  // Offline the sign-out is refused and the waiting set is kept.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Necesitas conexión para cerrar sesión" })).toBeVisible();
  await expect(page).toHaveURL("/app/cuenta");
  await context.setOffline(false);

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(countSets(email)).toBe(1);
});

// A set left on the phone when she closed the screen offline is sent the next time she opens it;
// the screen then shows it as saved, and saving it again updates that same set.
test("a set left on the phone is sent when she comes back, shows as saved and can be saved again", async ({ page, context }) => {
  const email = uniqueEmail("pendiente");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  await context.setOffline(true);
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();
  await page.close();
  await context.setOffline(false);
  expect(countSets(email)).toBe(0);

  const again = await context.newPage();
  await again.goto("/app");
  const row = again.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await expect(row.getByText("Guardada", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(row.getByLabel("Peso (kg)")).toHaveValue("40");
  expect(countSets(email)).toBe(1);

  await row.getByLabel("Peso (kg)").fill("45");
  await row.getByRole("button", { name: "Guardar serie" }).click();
  await expect(row.getByText("Guardada", { exact: true })).toBeVisible();
  await expect(row.getByRole("alert")).toHaveCount(0);
  expect(countSets(email)).toBe(1);
  expect(runSqlForEmail(`select weight_kg from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim()).toBe("45.00");
});

// Her session ended with the screen open: the set waits on the phone, she is told to sign in again,
// and it is sent once she does.
test("when her session ended she is told to sign in again and her set is sent once she does", async ({ page, context }) => {
  const email = uniqueEmail("expirada");
  await createUserWithPassword(email, PASSWORD);
  enrollWithTwoDays(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  await context.clearCookies();
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Tu sesión terminó. Vuelve a entrar para continuar." })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Sesión terminada" })).toBeVisible();
  expect(countSets(email)).toBe(0);

  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(() => countSets(email), { timeout: 30_000 }).toBe(1);
  await expect(page.getByRole("alert").filter({ hasText: "Tu sesión terminó" })).toHaveCount(0);
});
