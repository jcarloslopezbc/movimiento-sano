import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Today screen (odd/tasks/e5-workout-session.md S1, S2, S6).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run today e2e tests");

const PASSWORD = "hoy de prueba 2026";

// A published program whose block 1 uses a home/basic routine: day 1 with a follow-along video and
// two exercises (one with a demo), day 2 without a video. The student starts today.
function enrollWithHomeRoutine(email: string, environment: string, level: string) {
  const slug = uniqueEmail("hoy").split("@")[0]!.toLowerCase();
  const dayVideo = randomUUID();
  const demoVideo = randomUUID();
  runSqlForEmail(
    `with p as (insert into public.programs (slug, title, kind, duration_weeks, is_published)
                values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true) returning id),
          b as (insert into public.blocks (program_id, position, title) select id, 1, 'Bloque base' from p returning id),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'home', 'basic', 'Casa básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          dv as (insert into public.videos (provider, provider_id, title) values ('bunny', '${dayVideo}', 'Rutina día 1') returning id),
          ev as (insert into public.videos (provider, provider_id, title) values ('bunny', '${demoVideo}', 'Sentadilla demo') returning id),
          e1 as (insert into public.exercises (name, demo_video_id) select 'Sentadilla ${slug}', id from ev returning id),
          e2 as (insert into public.exercises (name) values ('Plancha ${slug}') returning id),
          d1 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title, video_id)
                 select t.id, 1, 4, 1, 'Pierna en casa', dv.id from t, dv returning id),
          d2 as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 2, 'Core en casa' from t returning id)
     select 1;
     -- One statement each, so the exercises keep their order.
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme, rest_seconds, tempo, intensity_type, intensity_value)
     select d.id, 1, e.id, '[{"reps": 12, "count": 3}]', 60, '3-1-2-0', 'rpe', 7
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Sentadilla ${slug}';
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 2, e.id, '[{"seconds": 30, "count": 2}]'
       from public.workout_days d join public.workout_templates t on t.id = d.workout_template_id, public.exercises e
      where t.title = 'Casa básico ${slug}' and d.day_index = 1 and e.name = 'Plancha ${slug}';
     with p as (select id from public.programs where slug = '${slug}')
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, p where u.email = :'email';
     insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', '${environment}', '${level}', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
  return { dayVideo, demoVideo, slug };
}

// odd/tasks/e14-wix-parity.md S1: the same block also uses a gym/basic routine (the machines version)
// whose day 1 has one exercise.
function addMachinesRoutine(slug: string) {
  runSqlForEmail(
    `with p as (select id from public.programs where slug = '${slug}'),
          b as (select b.id from public.blocks b, p where b.program_id = p.id and b.position = 1),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select id, 'gym', 'basic', 'Máquinas básico ${slug}', 4 from p returning id),
          m as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, t.id, 0 from b, t),
          e as (insert into public.exercises (name) values ('Prensa ${slug}') returning id),
          d as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                select id, 1, 4, 1, 'Pierna con máquinas' from t returning id)
     insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme)
     select d.id, 1, e.id, '[{"reps": 10, "count": 4}]' from d, e;`,
    "",
  );
}

// odd/tasks/routine-all-levels.md S2: a routine for every level serves an intermediate student, and
// in the gym a routine of her level wins over the one for every level.
test("an intermediate student follows the routines for every level, unless one is of her level", async ({ page }) => {
  const email = uniqueEmail("hoy-todos");
  await createUserWithPassword(email, PASSWORD);
  const { slug } = enrollWithHomeRoutine(email, "home", "intermediate");
  runSqlForEmail(
    `update public.workout_templates set level = null where title = 'Casa básico ${slug}';
     with p as (select id from public.programs where slug = '${slug}'),
          b as (select b.id from public.blocks b, p where b.program_id = p.id and b.position = 1),
          ta as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                 select id, 'gym', null, 'Gimnasio todas ${slug}', 4 from p returning id),
          ti as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                 select id, 'gym', 'intermediate', 'Gimnasio intermedio ${slug}', 4 from p returning id),
          ma as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, ta.id, 0 from b, ta),
          mi as (insert into public.block_templates (block_id, workout_template_id, week_offset) select b.id, ti.id, 0 from b, ti),
          da as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                 select id, 1, 4, 1, 'Pierna para todas' from ta)
     insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
     select id, 1, 4, 1, 'Pierna intermedio' from ti;`,
    "",
  );
  await signInWithPassword(page, email, PASSWORD);

  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await page.getByRole("navigation", { name: "Versión del entrenamiento" }).getByRole("link", { name: "Rutina Gimnasio" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna intermedio" })).toBeVisible();
});

// odd/tasks/e22-instant-day-switch.md S3: the phone has her week; another day shows without asking the
// server, the URL follows (back and forward too), and a day she logged in shows it when she returns.
test("a student switches between the days of her week at once, and back shows the day she left", async ({ page }) => {
  const email = uniqueEmail("hoy-dias");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  // The rest of her week arrives after the day.
  await expect(page.locator('[data-week="loaded"]')).toHaveCount(1);

  // Pages of Today asked for while she switches (prefetches of a link aside).
  const todayRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/app" && !request.headers()["next-router-prefetch"]) todayRequests.push(request.url());
  });
  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await days.getByRole("link", { name: "Día 2" }).click();
  await expect(page).toHaveURL("/app?dia=2&modo=casa");
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await expect(days.getByRole("link", { name: "Día 2" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await days.getByRole("link", { name: "Día 1 · hoy" }).click();
  await expect(page).toHaveURL("/app?dia=1&modo=casa");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  expect(todayRequests).toEqual([]);

  // A set saved on day 1 is there when she comes back from day 2.
  const firstSet = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await firstSet.getByLabel("Peso (kg)").fill("20");
  await firstSet.getByLabel("Repeticiones").fill("12");
  await firstSet.getByRole("button", { name: "Guardar serie" }).click();
  await expect(firstSet.getByText("Guardada")).toBeVisible();
  await days.getByRole("link", { name: "Día 2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await days.getByRole("link", { name: "Día 1 · hoy" }).click();
  await expect(firstSet.getByLabel("Peso (kg)")).toHaveValue("20");
  await expect(firstSet.getByLabel("Repeticiones")).toHaveValue("12");
  await expect(firstSet.getByText("Guardada")).toBeVisible();

  // Today without a day in the URL is her next day, also after the week was refreshed on another day.
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.locator('[data-week="loaded"]')).toHaveCount(1);
  const secondSet = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 2" });
  await secondSet.getByLabel("Peso (kg)").fill("20");
  await secondSet.getByLabel("Repeticiones").fill("12");
  await secondSet.getByRole("button", { name: "Guardar serie" }).click();
  await expect(secondSet.getByText("Guardada")).toBeVisible();
  const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname === "/app" && response.request().headers()["rsc"] === "1");
  await days.getByRole("link", { name: "Día 2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await refreshed;
  await page.goBack();
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
});

test("a student sees today's day of her routine, its video and its exercises, and can open another day", async ({ page }) => {
  const email = uniqueEmail("hoy-casa");
  await createUserWithPassword(email, PASSWORD);
  const { dayVideo, demoVideo } = enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);

  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.getByText("Bloque 1 · Semana 1 · Día 1")).toBeVisible();
  await expect(page.getByTitle("Rutina día 1")).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${dayVideo}?preload=false`);

  const exercises = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  await expect(exercises).toHaveCount(2);
  await expect(exercises.nth(0)).toContainText("Sentadilla");
  await expect(exercises.nth(0)).toContainText("12×3");
  await expect(exercises.nth(0)).toContainText("RPE 7");
  await expect(exercises.nth(0)).toContainText("Descanso 60 s");
  await expect(exercises.nth(0)).toContainText("Tempo 3-1-2-0");
  await expect(exercises.nth(1)).toContainText("30s×2");
  await exercises.nth(0).getByText("Ver demostración").click();
  await expect(page.getByTitle("Sentadilla demo")).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${demoVideo}?preload=false`);
  await page.getByRole("button", { name: "Cerrar demostración" }).click();
  await expect(page.getByTitle("Sentadilla demo")).toHaveCount(0);
  await expect(exercises.nth(1).getByText("Ver demostración")).toHaveCount(0);

  // Basic concepts help (odd/tasks/e14-wix-parity.md S5).
  await page.getByRole("button", { name: "¿Qué es RPE, RIR y tempo?" }).click();
  const concepts = page.getByRole("dialog", { name: "Conceptos básicos" });
  await expect(concepts.getByText("RIR 0: no te guardas ninguna repetición, vas al fallo. ¡Máximo esfuerzo!")).toBeVisible();
  await expect(concepts.getByText("RPE 10 equivale a RIR 0: no te queda ninguna repetición.")).toBeVisible();
  await expect(concepts.getByText("Bajas en 3 segundos.")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar conceptos" }).click();
  await expect(concepts).toHaveCount(0);

  // Tempo cue and rest timer (odd/tasks/e5-workout-session.md S4).
  await expect(exercises.nth(0)).toContainText("Baja en 3 s · Pausa 1 s abajo · Sube en 2 s · Sin pausa arriba");
  const timer = page.getByRole("timer", { name: "Descanso restante" });
  await expect(timer).toHaveCount(0);
  const firstSet = exercises.nth(0).getByRole("group", { name: "Serie 1" });
  await firstSet.getByLabel("Peso (kg)").fill("20");
  await firstSet.getByLabel("Repeticiones").fill("12");
  await firstSet.getByRole("button", { name: "Guardar serie" }).click();
  await expect(firstSet.getByText("Guardada")).toBeVisible();
  await expect(timer).toHaveText(/^(01:00|00:5\d)$/);
  await page.getByRole("button", { name: "Agregar 15 segundos" }).click();
  await expect(timer).toHaveText(/^01:(1[0-5]|0\d)$/);
  await page.getByRole("button", { name: "Saltar" }).click();
  await expect(timer).toHaveCount(0);

  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await expect(days.getByRole("link", { name: "Día 1 · hoy" })).toHaveAttribute("aria-current", "page");
  await days.getByRole("link", { name: "Día 2" }).click();
  await expect(page).toHaveURL("/app?dia=2&modo=casa");
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await expect(page.getByTitle("Rutina día 1")).toHaveCount(0);
  // Day 2 has no exercises: no concepts help.
  await expect(page.getByRole("button", { name: "¿Qué es RPE, RIR y tempo?" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");
});

test("without a routine for her environment and level she is told it is being prepared", async ({ page }) => {
  const email = uniqueEmail("hoy-gym");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "gym", "advanced");
  await signInWithPassword(page, email, PASSWORD);

  await expect(page.getByRole("heading", { level: 1, name: "Tu rutina se está preparando" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Ejercicios" })).toHaveCount(0);
});

test("a student switches today's day between the follow-along video and the machines version", async ({ page }) => {
  const email = uniqueEmail("hoy-version");
  await createUserWithPassword(email, PASSWORD);
  const { slug } = enrollWithHomeRoutine(email, "home", "basic");
  addMachinesRoutine(slug);
  await signInWithPassword(page, email, PASSWORD);

  const versions = page.getByRole("navigation", { name: "Versión del entrenamiento" });
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(versions.getByRole("link", { name: "Rutina Casa" })).toHaveAttribute("aria-current", "page");
  await versions.getByRole("link", { name: "Rutina Gimnasio" }).click();
  await expect(page).toHaveURL("/app?dia=1&modo=maquinas");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna con máquinas" })).toBeVisible();
  const exercises = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem");
  await expect(exercises).toHaveCount(1);
  await expect(exercises.nth(0)).toContainText("Prensa");
  await expect(page.getByTitle("Rutina día 1")).toHaveCount(0);

  // Day 2 exists only in the video version: no switch, and the day opens there.
  await page.getByRole("navigation", { name: "Días de la semana" }).getByRole("link", { name: "Día 2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await expect(versions).toHaveCount(0);
});

// The phone's copy of her week for Today offline, read from the offline database in the page.
function readSnapshots() {
  return new Promise<{ userId: string; environment: string; weeks: Record<string, { days: { day: { title: string } }[] }> }[]>((resolve, reject) => {
    const open = indexedDB.open("movimiento-sano");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("today-snapshot")) {
        db.close();
        resolve([]);
        return;
      }
      const all = db.transaction("today-snapshot").objectStore("today-snapshot").getAll();
      all.onsuccess = () => {
        db.close();
        resolve(all.result);
      };
      all.onerror = () => reject(all.error);
    };
  });
}

// odd/tasks/e20-offline-today.md S2, S8: Today keeps a copy of her whole week on the phone, with video
// titles but no player links, merged per version she opens, and wiped when she signs out.
test("Today keeps a copy of her week on the phone for offline use, only while she is signed in", async ({ page }) => {
  const email = uniqueEmail("hoy-copia");
  await createUserWithPassword(email, PASSWORD);
  const { dayVideo, demoVideo, slug } = enrollWithHomeRoutine(email, "home", "basic");
  addMachinesRoutine(slug);

  // Signed out, the week is never served.
  const anonymous = await page.request.get("/app/today-snapshot", { maxRedirects: 0 });
  expect(anonymous.status()).toBeGreaterThanOrEqual(300);
  expect(anonymous.status()).toBeLessThan(400);

  // The copy is written from the week Today loaded, without asking for it again (odd/tasks/e22-instant-day-switch.md S4).
  const snapshotRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/app/today-snapshot") snapshotRequests.push(request.url());
  });
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  expect(snapshotRequests).toEqual([]);
  const [home] = await page.evaluate(readSnapshots);
  expect(home!.environment).toBe("home");
  expect(Object.keys(home!.weeks)).toEqual(["home"]);
  expect(home!.weeks.home!.days.map((day) => day.day.title)).toEqual(["Pierna en casa", "Core en casa"]);
  const stored = JSON.stringify(home);
  expect(stored).toContain("Rutina día 1");
  expect(stored).toContain("Sentadilla demo");
  expect(stored).not.toContain(dayVideo);
  expect(stored).not.toContain(demoVideo);
  expect(stored).not.toContain("player.mediadelivery.net");

  // Opening the machines version adds it; day 2 only exists at home.
  await page.goto("/app?dia=1&modo=maquinas");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna con máquinas" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots))[0]?.environment).toBe("gym");
  const [both] = await page.evaluate(readSnapshots);
  expect(Object.keys(both!.weeks).sort()).toEqual(["gym", "home"]);
  expect(both!.weeks.gym!.days.map((day) => day.day.title)).toEqual(["Pierna con máquinas", "Core en casa"]);

  // Sign-out wipes it with the queue.
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Cuenta" }).click();
  await expect(page).toHaveURL("/app/cuenta");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
  const databases = await page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name));
  expect(databases).not.toContain("movimiento-sano");
});

// Network emulation for the service worker's target (Target.sendMessageToTarget: Playwright's CDP
// sessions attach to pages only). Its navigation preload is turned off so it fetches by itself. The
// emulation can also fire offline/online on the open page, whose SerwistProvider then reloads it
// (`reloadOnOnline`) over the next navigation; so while the worker is offline the tab's pages ignore
// those events (`holdOnlineEvents`, set before the app's own listeners), until `releaseOnlineEvents`.
const holdOnlineEvents = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => {
    for (const type of ["online", "offline"]) {
      window.addEventListener(type, (event) => sessionStorage.getItem("e2e-hold-online") && event.stopImmediatePropagation(), true);
    }
  });
const releaseOnlineEvents = (page: import("@playwright/test").Page) => page.evaluate(() => sessionStorage.removeItem("e2e-hold-online"));
// Server Actions are POSTs, which the worker does not handle (its routes are GETs): without a
// connection they fail in the page, so they are blocked there too.
const blockServerActions = (page: import("@playwright/test").Page) => page.route("**/*", (route) => (route.request().headers()["next-action"] ? route.abort("internetdisconnected") : route.fallback()));

// Returns how to give the worker its network back.
async function takeServiceWorkerOffline(page: import("@playwright/test").Page): Promise<() => Promise<void>> {
  await page.evaluate(async () => {
    sessionStorage.setItem("e2e-hold-online", "1");
    await (await navigator.serviceWorker.ready).navigationPreload.disable();
  });
  // The worker of this page's browser context: earlier tests' contexts may still have theirs.
  const pageSession = await page.context().newCDPSession(page);
  const { targetInfo } = await pageSession.send("Target.getTargetInfo");
  await pageSession.detach();
  const cdp = await page.context().browser()!.newBrowserCDPSession();
  const { targetInfos } = await cdp.send("Target.getTargets");
  const worker = targetInfos.find((target) => target.type === "service_worker" && target.url.endsWith("/sw.js") && target.browserContextId === targetInfo.browserContextId);
  if (!worker) throw new Error("No service worker target");
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: worker.targetId, flatten: false });
  const send = (id: number, method: string, params: object) => cdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) });
  const answer = (id: number) =>
    new Promise<void>((resolve) =>
      cdp.on("Target.receivedMessageFromTarget", (event) => {
        if (event.sessionId === sessionId && (JSON.parse(event.message) as { id?: number }).id === id) resolve();
      }),
    );
  const network = async (id: number, offline: boolean) => {
    const answered = answer(id);
    await send(id, "Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await answered;
  };
  await send(1, "Network.enable", {});
  await network(2, true);
  return () => network(3, false);
}

// odd/tasks/e20-offline-today.md S3, S4, S6: Today from the phone's copy of her week, served by the
// worker for /app without a connection; what she logs stays on the phone.
test("Today from the phone shows her week, keeps what she logged on the phone and switches days in place", async ({ page }) => {
  await holdOnlineEvents(page);
  const email = uniqueEmail("hoy-telefono");
  await createUserWithPassword(email, PASSWORD);
  const { slug } = enrollWithHomeRoutine(email, "home", "basic");
  addMachinesRoutine(slug);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await takeServiceWorkerOffline(page);
  await blockServerActions(page);
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.getByText("Bloque 1 · Semana 1 · Día 1")).toBeVisible();
  await expect(page.getByRole("region", { name: "Video de la sesión" }).getByText("Video disponible con conexión")).toBeVisible();
  await expect(page.getByText("Demostración: Video disponible con conexión")).toBeVisible();
  // This week's copy: no notice about its date.
  await expect(page.getByRole("note")).toHaveCount(0);

  const squat = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0);
  const first = squat.getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  // Another day and back, without leaving the page.
  const days = page.getByRole("navigation", { name: "Días de la semana" });
  await days.getByRole("link", { name: /^Día 2/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();
  await expect(page).toHaveURL("/app?dia=2&modo=casa");
  await days.getByRole("link", { name: /^Día 1/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  // Opened again, the set waiting on the phone is still there.
  await page.goto("/app?dia=1&modo=casa");
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();
  await expect(first.getByLabel("Peso (kg)")).toHaveValue("40");

  // She never opened the machines version online: the phone has no copy of it to switch to.
  await expect(page.getByRole("navigation", { name: "Versión del entrenamiento" })).toHaveCount(0);

  expect(runSqlForEmail(`select count(*) from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim()).toBe("0");
});

test("Today from the phone without a copy of her week says there is no connection", async ({ page }) => {
  await holdOnlineEvents(page);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await takeServiceWorkerOffline(page);
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Sin conexión" })).toBeVisible();
});

// odd/tasks/e20-offline-today.md S8 (L13): opened directly while online, Today from the phone goes to
// the server's Today, so a copy left after her session ended without signing out is not shown.
test("Today from the phone opened while online needs her session", async ({ page, context }) => {
  const email = uniqueEmail("hoy-directo");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);

  await page.goto("/~hoy?dia=2&modo=casa");
  await expect(page).toHaveURL("/app?dia=2&modo=casa");
  await expect(page.getByRole("heading", { level: 1, name: "Core en casa" })).toBeVisible();

  // Her session ends without signing out: the copy is still on the phone, but not shown.
  await context.clearCookies();
  await page.goto("/~hoy");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toHaveCount(0);
  expect((await page.evaluate(readSnapshots)).length).toBe(1);
});

// odd/tasks/e20-offline-today.md S7: when the connection returns, Today from the phone becomes the
// server's Today for the same day, what she logged on the phone is sent, and the copy is refreshed.
test("when the connection returns Today from the phone becomes the server's Today with her set sent", async ({ page }) => {
  await holdOnlineEvents(page);
  const email = uniqueEmail("hoy-vuelve");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  const goOnline = await takeServiceWorkerOffline(page);
  await blockServerActions(page);
  await page.goto("/app?dia=1&modo=casa");
  const video = page.getByRole("region", { name: "Video de la sesión" });
  await expect(video.getByText("Video disponible con conexión")).toBeVisible();
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("35");
  await first.getByLabel("Repeticiones").fill("12");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  // The connection returns: the page reloads (SerwistProvider) into the server's Today.
  await goOnline();
  await page.unrouteAll();
  await releaseOnlineEvents(page);
  await page.evaluate(() => window.dispatchEvent(new Event("online"))).catch(() => undefined);
  await expect(page.getByTitle("Rutina día 1")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL("/app?dia=1&modo=casa");
  await expect(first.getByText("Guardada", { exact: true })).toBeVisible({ timeout: 30_000 });
  const sets = () => runSqlForEmail(`select count(*) from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim();
  await expect.poll(sets).toBe("1");

  // The copy on the phone now holds the sent set.
  const loggedInCopy = () =>
    page.evaluate(async () => {
      const snapshots = (await new Promise((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction("today-snapshot").objectStore("today-snapshot").getAll();
          all.onsuccess = () => resolve(all.result);
        };
      })) as { weeks: { home: { days: { day: { dayIndex: number }; exercises: { loggedSets: unknown[] }[] }[] } } }[];
      const day = snapshots[0]?.weeks.home.days.find((candidate) => candidate.day.dayIndex === 1);
      return day?.exercises.reduce((count, exercise) => count + exercise.loggedSets.length, 0) ?? 0;
    });
  await expect.poll(loggedInCopy, { timeout: 30_000 }).toBe(1);
});

// odd/tasks/e20-offline-today.md S5: the connection drops on Today; the tabs and the in-page links to
// other screens do not navigate and she is told to go back to Today.
test("without a connection the links to other screens say to go back to Today", async ({ page, context }) => {
  const email = uniqueEmail("hoy-aviso");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();

  await context.setOffline(true);
  const notice = page.getByRole("alert").filter({ hasText: "Sin conexión. Vuelve a Hoy para seguir tu rutina; tus registros están guardados en el teléfono." });
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Progreso" }).click();
  await expect(notice).toBeVisible();
  await expect(page).toHaveURL("/app");
  await page.getByRole("link", { name: "Mis programas" }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
});

// odd/tasks/e20-offline-today.md S3, S5: without a connection the service worker answers Today from the
// phone, and any other screen with the offline page, which leads back to Today. Playwright's
// setOffline does not reach the service worker (navigations fail before it), and routing requests can
// bypass the worker; so the worker itself is taken offline through DevTools.
test("without a connection Today opens from the phone, and another screen leads back to Today", async ({ page }) => {
  await holdOnlineEvents(page);
  const email = uniqueEmail("hoy-sin-red");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await takeServiceWorkerOffline(page);
  await page.goto("/app?dia=1&modo=casa");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  // Only the copy on the phone has no player link.
  await expect(page.getByRole("region", { name: "Video de la sesión" }).getByText("Video disponible con conexión")).toBeVisible();
  await expect(page).toHaveURL("/app?dia=1&modo=casa");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");

  await page.goto("/app/progreso");
  await expect(page.getByRole("heading", { level: 1, name: "Sin conexión" })).toBeVisible();
  await page.getByRole("link", { name: "Volver a Hoy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Video de la sesión" }).getByText("Video disponible con conexión")).toBeVisible();
});

// A copy past her program week is still shown without a connection, with the date it was saved, so
// she knows it may not be this week's routine.
test("Today from the phone says when its copy is from an earlier week", async ({ page }) => {
  await holdOnlineEvents(page);
  const email = uniqueEmail("hoy-vieja");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  // The copy is aged: saved on 2026-11-20 (noon in Mexico City), for a week that ended on 2026-11-26.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("today-snapshot", "readwrite");
          const store = tx.objectStore("today-snapshot");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const record of all.result as { savedAt: number; weeks: Record<string, { endsOn?: string }> }[]) {
              record.savedAt = Date.parse("2026-11-20T18:00:00Z");
              for (const week of Object.values(record.weeks)) week.endsOn = "2026-11-26";
              store.put(record);
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );

  await takeServiceWorkerOffline(page);
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect(page.getByRole("note")).toHaveText("Esta es tu rutina guardada el 20 de noviembre. Conéctate para ver la de esta semana.");
});

// Sets she typed but did not save are not lost when the connection returns: Today from the phone waits
// for her to save them, then becomes the server's Today; Today online no longer reloads at all.
test("when the connection returns Today keeps the sets she typed and has not saved", async ({ page }) => {
  await holdOnlineEvents(page);
  const email = uniqueEmail("hoy-escrito");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });

  // Today online: an `online` event leaves what she typed in place.
  await first.getByLabel("Peso (kg)").fill("31");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(first.getByLabel("Peso (kg)")).toHaveValue("31");
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  // Today from the phone: she types, the connection returns before she saves.
  const goOnline = await takeServiceWorkerOffline(page);
  await blockServerActions(page);
  await page.goto("/app?dia=1&modo=casa");
  await expect(page.getByRole("region", { name: "Video de la sesión" }).getByText("Video disponible con conexión")).toBeVisible();
  await first.getByLabel("Peso (kg)").fill("37");
  await first.getByLabel("Repeticiones").fill("11");
  await goOnline();
  await page.unrouteAll();
  await releaseOnlineEvents(page);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("status").filter({ hasText: "Volvió la conexión. Guarda tus series y la página se actualizará." })).toBeVisible();
  await expect(first.getByLabel("Peso (kg)")).toHaveValue("37");
  await expect(page.getByText("Video disponible con conexión").first()).toBeVisible();

  // Saved: the page becomes the server's Today with her set.
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(page.getByTitle("Rutina día 1")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL("/app?dia=1&modo=casa");
  await expect(first.getByLabel("Peso (kg)")).toHaveValue("37");
  const weights = () => runSqlForEmail(`select string_agg(weight_kg::text, ',') from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim();
  await expect.poll(weights).toBe("37.00");
});

// odd/tasks/e20-offline-today.md L25: after a deploy another tab upgrades the phone's database; this
// tab, running the older app, says so and does not pretend a set was saved.
test("a tab running an older version of the app says to update instead of failing to save in silence", async ({ page }) => {
  const email = uniqueEmail("hoy-version");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);

  // A newer version of the app opens the database at a higher version.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano", 99);
        open.onsuccess = () => {
          open.result.close();
          resolve();
        };
        open.onerror = () => reject(open.error);
        open.onblocked = () => reject(new Error("blocked"));
      }),
  );
  await expect(page.getByRole("alert").filter({ hasText: "Hay una versión nueva de la app. Actualiza para seguir guardando tus series." })).toBeVisible();

  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("40");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByRole("alert")).toHaveText("No pudimos guardar en el teléfono. Actualiza la página e inténtalo de nuevo.");
  await expect(first.getByText("Guardada", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Actualizar" })).toBeVisible();
});

// odd/tasks/e20-offline-today.md L26: another tab keeps an older version of the phone's database open,
// so this tab waits to upgrade it; she is told to close that tab, and saving goes on once she does.
test("Today says to close a tab with the older app that blocks the database, and goes on once it closes", async ({ page, context }) => {
  const email = uniqueEmail("hoy-bloqueo");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");

  // Tab A: an older app that opened the database at version 1 and never lets it go.
  await page.goto("/~offline");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("workout-queue", { keyPath: "id" });
        open.onsuccess = () => {
          (window as unknown as { held: IDBDatabase }).held = open.result;
          resolve();
        };
        open.onerror = () => reject(open.error);
      }),
  );

  // Tab B: Today, whose upgrade to version 2 waits for tab A.
  const today = await context.newPage();
  await signInWithPassword(today, email, PASSWORD);
  await expect(today.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  const notice = today.getByRole("alert").filter({ hasText: "La app sigue abierta en otra pestaña con una versión anterior. Ciérrala para seguir guardando tus series." });
  await expect(notice).toBeVisible();

  await page.close();
  await expect(notice).toHaveCount(0);
  const first = today.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("42");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada", { exact: true })).toBeVisible();
  const sets = () => runSqlForEmail(`select count(*) from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim();
  await expect.poll(sets).toBe("1");
});


// odd/tasks/e20-offline-today.md S9: a phone still on version 1 of the offline database (only the
// workout queue, from before Today offline) is upgraded to version 2 by the new app without losing
// the sets waiting there: they reach the server, and the copy of her week is stored next to them.
test("the new app upgrades a version 1 database on the phone and keeps the sets waiting in it", async ({ page, context }) => {
  const email = uniqueEmail("hoy-v1");
  await createUserWithPassword(email, PASSWORD);
  enrollWithHomeRoutine(email, "home", "basic");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(async () => (await page.evaluate(readSnapshots)).length).toBe(1);

  // A set saved without network waits in the queue.
  await context.setOffline(true);
  const first = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").nth(0).getByRole("group", { name: "Serie 1" });
  await first.getByLabel("Peso (kg)").fill("44");
  await first.getByLabel("Repeticiones").fill("10");
  await first.getByRole("button", { name: "Guardar serie" }).click();
  await expect(first.getByText("Guardada en el teléfono")).toBeVisible();

  // The phone's database goes back to what version 1 held: the same queue, no copy of her week.
  const queued = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const current = open.result;
          const all = current.transaction("workout-queue").objectStore("workout-queue").getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => {
            const entries = all.result;
            current.close();
            const removal = indexedDB.deleteDatabase("movimiento-sano");
            removal.onerror = () => reject(removal.error);
            removal.onsuccess = () => {
              const v1 = indexedDB.open("movimiento-sano", 1);
              v1.onerror = () => reject(v1.error);
              v1.onupgradeneeded = () => {
                const store = v1.result.createObjectStore("workout-queue", { keyPath: "id" });
                for (const entry of entries) store.put(entry);
              };
              v1.onsuccess = () => {
                const stores = [...v1.result.objectStoreNames];
                v1.result.close();
                if (stores.join() !== "workout-queue") reject(new Error(`unexpected stores ${stores.join()}`));
                else resolve(entries.length);
              };
            };
          };
        };
      }),
  );
  expect(queued).toBe(1);
  await page.close();

  const sets = () => runSqlForEmail(`select count(*) from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim();
  expect(sets()).toBe("0");

  // The new app opens on the phone with network: it upgrades the database, sends the waiting set and
  // stores the copy of her week.
  await context.setOffline(false);
  const today = await context.newPage();
  await today.goto("/app");
  await expect(today.getByRole("heading", { level: 1, name: "Pierna en casa" })).toBeVisible();
  await expect.poll(sets, { timeout: 30_000 }).toBe("1");
  expect(runSqlForEmail(`select weight_kg || ' ' || reps from public.set_logs l join public.workout_sessions s on s.id = l.session_id join auth.users u on u.id = s.user_id where u.email = :'email';`, email).trim()).toBe("44.00 10");
  await expect.poll(async () => (await today.evaluate(readSnapshots)).length).toBe(1);
  const database = await today.evaluate(
    () =>
      new Promise<{ version: number; queued: number }>((resolve, reject) => {
        const open = indexedDB.open("movimiento-sano");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const count = db.transaction("workout-queue").objectStore("workout-queue").count();
          count.onerror = () => reject(count.error);
          count.onsuccess = () => {
            db.close();
            resolve({ version: db.version, queued: count.result });
          };
        };
      }),
  );
  expect(database).toEqual({ version: 2, queued: 0 });
});
