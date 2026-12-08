import { expect, type Page, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Weekly habits (odd/tasks/e14-wix-parity.md S4): the student checks the bitácora habits per day;
// staff keep the list at /admin/habitos.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run habits e2e tests");
// The habit list is one shared list: the coach test edits it, so these tests run one after another.
test.describe.configure({ mode: "serial" });

const PASSWORD = "habitos de prueba 2026";
const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

// Today's weekday in Mexico City, Monday = 0, as the habit grid counts it.
function todayIndex(): number {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", weekday: "short" }).format(new Date());
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
}

async function signInAsOnboardedStudent(page: Page): Promise<string> {
  const email = uniqueEmail("habitos");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  return email;
}

test("a student checks a habit today, finds it after a reload and cannot check a day that has not come", async ({ page }) => {
  const email = await signInAsOnboardedStudent(page);
  const grid = page.getByRole("table", { name: "Hábitos de la semana" });
  for (const habit of ["Moverme", "Tomar dos litros de agua.", "Verduras en cada comida", "Horario para dormir", "Tomar el sol"]) {
    await expect(grid.getByRole("rowheader", { name: habit })).toBeVisible();
  }

  const today = DAYS[todayIndex()]!;
  const water = grid.getByRole("checkbox", { name: `Tomar dos litros de agua., ${today}` });
  await water.check();
  await expect.poll(() => runSqlForEmail(`select count(*) from public.habit_checks c join auth.users u on u.id = c.user_id where u.email = :'email';`, email)).toBe("1");
  await page.reload();
  await expect(water).toBeChecked();
  await water.uncheck();
  await expect.poll(() => runSqlForEmail(`select count(*) from public.habit_checks c join auth.users u on u.id = c.user_id where u.email = :'email';`, email)).toBe("0");

  if (todayIndex() < 6) await expect(grid.getByRole("checkbox", { name: `Moverme, ${DAYS[todayIndex() + 1]}` })).toBeDisabled();
});

test("the coach adds a habit and hides it, and the student's week follows", async ({ page, browser }) => {
  const coach = uniqueEmail("habitos-coach");
  await createUserWithPassword(coach, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, coach);
  await signInWithPassword(page, coach, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/admin");
  await page.getByRole("navigation", { name: "Menú del panel" }).getByRole("link", { name: "Hábitos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hábitos" })).toBeVisible();

  const title = `Estirar ${Date.now()}`;
  const add = page.getByRole("form", { name: "Agregar hábito" });
  await add.getByLabel("Nuevo hábito").fill(title);
  await add.getByRole("button", { name: "Agregar hábito" }).click();
  await expect(add.getByText("Listo. Agregamos el hábito.")).toBeVisible();
  await add.getByLabel("Nuevo hábito").fill("   ");
  await add.getByRole("button", { name: "Agregar hábito" }).click();
  await expect(add.getByText("Escribe el hábito (máximo 80 caracteres).")).toBeVisible();

  const student = await browser.newPage();
  await signInAsOnboardedStudent(student);
  await expect(student.getByRole("table", { name: "Hábitos de la semana" }).getByRole("rowheader", { name: title })).toBeVisible();

  const form = page.getByRole("form", { name: `Hábito ${title}` });
  await form.getByLabel("Visible para las alumnas").uncheck();
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form.getByText("Listo. Guardamos el hábito.")).toBeVisible();
  await student.reload();
  await expect(student.getByRole("table", { name: "Hábitos de la semana" }).getByRole("rowheader", { name: "Moverme" })).toBeVisible();
  await expect(student.getByRole("table", { name: "Hábitos de la semana" }).getByRole("rowheader", { name: title })).toHaveCount(0);
  await student.close();
});

test("a student never receives the habits admin", async ({ page }) => {
  await signInAsOnboardedStudent(page);
  await page.goto("/admin/habitos");
  await expect(page).toHaveURL("/app");
  const body = await (await page.request.get("/admin/habitos", { maxRedirects: 0 })).text();
  expect(body).not.toContain("Agregar hábito");
});
