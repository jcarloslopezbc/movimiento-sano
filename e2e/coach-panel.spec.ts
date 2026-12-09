import { expect, type Page, test } from "@playwright/test";

import { createStudent, createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Coach panel (odd/tasks/e7-check-ins.md T3: S5 dashboard and inbox, S4 actions, S2 thresholds).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run coach panel e2e tests");

const PASSWORD = "panel del equipo 2026";

// Every test here seeds or resolves alerts, which moves the global badge: run them one at a time.
test.describe.configure({ mode: "serial" });

async function signInAsCoach(page: Page) {
  const email = uniqueEmail("panel-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

// A student with an active enrollment, a check-in with pain (the database raises its pain alert, as in
// production) and a fatigue and an inactivity alert inserted as the daily job would leave them.
async function seedStudentWithAlerts(): Promise<string> {
  const email = uniqueEmail("panel-alumna");
  await createStudent(email);
  const slug = `panel-e2e-${Math.random().toString(16).slice(2, 10)}`;
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('${slug}', 'Programa panel e2e', 'annual_guide', 48, true) returning id
     ), e as (
       insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
       select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual', 1, 1
         from auth.users u, p where u.email = :'email' returning id, user_id
     )
     insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones, notes)
     select user_id, id, 'week', 1, 1, 5, true, true, array['Lumbar', 'Cadera'], 'Tensión lumbar al bajar' from e;
     insert into public.alerts (user_id, kind, payload)
     select u.id, 'high_fatigue_streak', '{"weeks": 2, "threshold": 8}'::jsonb from auth.users u where u.email = :'email';
     insert into public.alerts (user_id, kind, payload)
     select u.id, 'inactive', '{"days": 12, "last_active_on": "2026-11-22", "threshold": 10}'::jsonb from auth.users u where u.email = :'email';`,
    email,
  );
  return email;
}

function alertRow(page: Page, student: string, label: string) {
  return page
    .getByRole("list", { name: "Alertas" })
    .getByRole("listitem")
    .filter({ hasText: student })
    .filter({ hasText: label });
}

async function badgeCount(page: Page): Promise<number> {
  const badge = page.getByRole("navigation", { name: "Menú del panel" }).getByLabel(/alertas sin resolver/);
  return Number((await badge.textContent()) ?? "0");
}

// The badge counts every unresolved alert (open or reviewed), and other tests add and resolve alerts
// in parallel: compare it with the database at the same moment, never with an earlier reading.
async function expectBadgeMatchesDatabase(page: Page) {
  await expect
    .poll(async () => {
      await page.reload();
      const stored = Number(runSqlForEmail(`select count(*) from public.alerts where status in ('open', 'acknowledged');`, ""));
      return (await badgeCount(page)) === stored;
    }, { timeout: 20_000 })
    .toBe(true);
}

function painAlertStatus(student: string): string {
  return runSqlForEmail(
    `select a.status from public.alerts a join auth.users u on u.id = a.user_id where u.email = :'email' and a.kind = 'pain_reported';`,
    student,
  );
}

test("the sidebar links the admin sections and the dashboard shows its KPIs and recent students", async ({ page }) => {
  const student = await seedStudentWithAlerts();
  await signInAsCoach(page);
  await page.goto("/admin");

  await expect(page.getByRole("heading", { level: 1, name: "Panel de coach" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menú del panel" });
  for (const name of ["Programas", "Ejercicios", "Biblioteca", "Inscripciones", "Pagos", "Umbrales de alertas"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }

  const kpis = page.getByRole("region", { name: "Indicadores principales" });
  for (const name of ["Alumnas activas", "Adherencia promedio", "Alertas abiertas", "Transferencias por confirmar"]) {
    await expect(kpis.getByRole("heading", { name })).toBeVisible();
  }

  // Recent students: the seeded student has an enrollment starting today and a pain alert.
  const recent = page.getByRole("table", { name: "Alumnas recientes" });
  await expect(recent.getByRole("row").filter({ hasText: student })).toContainText("Alerta dolor");

  // An existing section still opens from the sidebar, under the same shell.
  await nav.getByRole("link", { name: "Pagos" }).click();
  await expect(page).toHaveURL("/admin/pagos");
  await expect(page.getByRole("heading", { level: 1, name: "Pagos" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Pagos" })).toHaveAttribute("aria-current", "page");
});

test("the inbox filters by kind and status, marks an alert reviewed and resolves it with a note", async ({ page }) => {
  const student = await seedStudentWithAlerts();
  await signInAsCoach(page);
  await page.goto("/admin");

  const pain = alertRow(page, student, "Dolor reportado · Lumbar y Cadera");
  await expect(pain).toContainText("Bloque 1 · Semana 1");
  await expect(pain).toContainText("“Tensión lumbar al bajar”");
  await expect(alertRow(page, student, "Fatiga ≥ 8/10 · 2 semanas")).toBeVisible();
  await expect(alertRow(page, student, "Inactividad · 12 días sin registrar")).toContainText("Última actividad: 22 de noviembre");

  // Filter by kind: only inactivity remains for this student.
  await page.getByRole("navigation", { name: "Filtrar alertas por tipo" }).getByRole("link", { name: "Inactividad" }).click();
  await expect(page).toHaveURL(/tipo=inactive/);
  await expect(alertRow(page, student, "Inactividad")).toBeVisible();
  await expect(alertRow(page, student, "Dolor reportado")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Filtrar alertas por tipo" }).getByRole("link", { name: "Todas" }).click();

  // "Marcar revisada": the alert stays unresolved (and in the badge) but shows as reviewed.
  await pain.getByRole("button", { name: "Marcar revisada" }).click();
  await expect(pain.getByText("Revisada", { exact: true })).toBeVisible();
  expect(painAlertStatus(student)).toBe("acknowledged");
  await expectBadgeMatchesDatabase(page);
  await page.getByRole("navigation", { name: "Filtrar alertas por estado" }).getByRole("link", { name: "Revisadas" }).click();
  await expect(alertRow(page, student, "Dolor reportado")).toBeVisible();
  await expect(alertRow(page, student, "Fatiga")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Filtrar alertas por estado" }).getByRole("link", { name: "Sin resolver" }).click();

  // "Resolver con nota" needs a note.
  await pain.getByRole("button", { name: "Resolver con nota" }).click();
  const form = page.getByRole("form", { name: `Resolver alerta de ${student}` });
  await form.getByLabel("Nota de resolución").fill("   ");
  await form.getByRole("button", { name: "Guardar resolución" }).click();
  await expect(form.getByText("Escribe una nota para resolver la alerta.")).toBeVisible();

  await form.getByLabel("Nota de resolución").fill("Hablé con ella: ajustamos el peso muerto.");
  await form.getByRole("button", { name: "Guardar resolución" }).click();
  await expect(alertRow(page, student, "Dolor reportado")).toHaveCount(0);
  expect(painAlertStatus(student)).toBe("resolved");
  await expectBadgeMatchesDatabase(page);

  // Resolved alerts keep who closed them and the note.
  await page.getByRole("navigation", { name: "Filtrar alertas por estado" }).getByRole("link", { name: "Resueltas" }).click();
  await expect(alertRow(page, student, "Dolor reportado")).toContainText("Hablé con ella: ajustamos el peso muerto.");
  await expect(alertRow(page, student, "Dolor reportado").getByRole("button")).toHaveCount(0);
});

test("a coach edits the alert thresholds", async ({ page }) => {
  await signInAsCoach(page);
  await page.goto("/admin/alertas");

  const form = page.getByRole("form", { name: "Umbrales de alertas" });
  await form.getByLabel("Fatiga mínima que alerta (1 a 10)").fill("11");
  await form.getByLabel("Check-ins seguidos con fatiga alta").fill("2.5");
  await form.getByRole("button", { name: "Guardar umbrales" }).click();
  await expect(form.getByText("Elige de 1 a 10.")).toBeVisible();
  await expect(form.getByText("Usa un número entero.")).toBeVisible();

  await form.getByLabel("Fatiga mínima que alerta (1 a 10)").fill("9");
  await form.getByLabel("Check-ins seguidos con fatiga alta").fill("3");
  await form.getByLabel("Días sin sesión completada").fill("14");
  await form.getByRole("button", { name: "Guardar umbrales" }).click();
  await expect(form.getByText("Umbrales guardados.", { exact: false })).toBeVisible();

  await page.reload();
  await expect(form.getByLabel("Fatiga mínima que alerta (1 a 10)")).toHaveValue("9");
  await expect(form.getByLabel("Check-ins seguidos con fatiga alta")).toHaveValue("3");
  await expect(form.getByLabel("Días sin sesión completada")).toHaveValue("14");

  // Back to the defaults the migration seeds, so other runs start from them.
  await form.getByLabel("Fatiga mínima que alerta (1 a 10)").fill("8");
  await form.getByLabel("Check-ins seguidos con fatiga alta").fill("2");
  await form.getByLabel("Días sin sesión completada").fill("10");
  await form.getByRole("button", { name: "Guardar umbrales" }).click();
  await expect(form.getByText("Umbrales guardados.", { exact: false })).toBeVisible();
});

test("a student never receives the panel, the inbox or the thresholds", async ({ page }) => {
  const email = uniqueEmail("panel-student");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  for (const path of ["/admin", "/admin/alertas", "/admin/diario"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/app");
    const body = await (await page.request.get(path, { maxRedirects: 0 })).text();
    expect(body).not.toContain("Bandeja de alertas");
    expect(body).not.toContain("Umbrales de alertas");
    expect(body).not.toContain("/admin/programas");
    expect(body).not.toContain("Diario de sesiones");
  }
});

// odd/tasks/e14-wix-parity.md S3: the coach reads what students wrote after a session.
test("the coach reads the session diaries of her students", async ({ page }) => {
  const email = await seedStudentWithAlerts();
  runSqlForEmail(
    `with e as (select e.id, e.user_id, e.program_id from public.enrollments e join auth.users u on u.id = e.user_id where u.email = :'email'),
          t as (insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
                select program_id, 'home', 'basic', 'Diario e2e', 4 from e returning id),
          d as (insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
                select id, 1, 4, 2, 'Tren superior + cardio' from t returning id)
     insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id, feeling, to_improve, session_rpe)
     select e.user_id, e.id, d.id, 1, 1, 2, now(), gen_random_uuid(), 'Me costó el cardio', 'Respirar en los escaladores', 9 from e, d;`,
    email,
  );
  await signInAsCoach(page);
  await page.goto("/admin");
  await page.getByRole("navigation", { name: "Menú del panel" }).getByRole("link", { name: "Diario" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Diario de sesiones" })).toBeVisible();
  const entry = page.getByRole("list", { name: "Diarios" }).getByRole("listitem").filter({ hasText: email });
  await expect(entry).toContainText("Bloque 1 · Semana 1 · Día 2: Tren superior + cardio");
  await expect(entry).toContainText("Cómo se sintió: Me costó el cardio");
  await expect(entry).toContainText("Qué mejorar: Respirar en los escaladores");
  await expect(entry).toContainText("RPE 9");
});
