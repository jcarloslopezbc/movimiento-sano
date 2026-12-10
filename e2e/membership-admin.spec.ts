import { expect, type Page, test } from "@playwright/test";

import { createStudent, createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Membership admin (odd/tasks/e18-membership.md T3: S1 plans and programs, S2 prices, S9 transfers).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run membership admin e2e tests");

const PASSWORD = "panel del equipo 2026";

async function signInAsCoach(page: Page) {
  const email = uniqueEmail("mem-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

test("a coach creates a plan, picks two programs, sets prices and confirms a membership transfer", async ({ page }) => {
  const suffix = Math.random().toString(16).slice(2, 8);
  const planTitle = `Plan e2e ${suffix}`;
  const programA = `Programa A ${suffix}`;
  const programB = `Programa B ${suffix}`;
  runSqlForEmail(
    `insert into public.programs (slug, title, kind, duration_weeks, is_published) values
       ('mem-a-${suffix}', '${programA}', 'annual_guide', 48, true),
       ('mem-b-${suffix}', '${programB}', 'core_sano', 8, false);`,
    "unused@example.com",
  );

  await signInAsCoach(page);
  await page.goto("/admin/membresias");
  const create = page.getByRole("form", { name: "Nuevo plan" });
  // Only spaces: the browser's required check passes and the server refuses the empty name.
  await create.getByLabel("Nombre").fill("   ");
  await create.getByRole("button", { name: "Crear plan" }).click();
  await expect(create.getByText("Escribe el nombre del plan.")).toBeVisible();
  await create.getByLabel("Nombre").fill(planTitle);
  await create.getByRole("button", { name: "Crear plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: planTitle })).toBeVisible();

  // Two programs, one of them still a draft.
  const programs = page.getByRole("form", { name: "Programas del plan" });
  await programs.getByLabel(programA).check();
  await programs.getByLabel(`${programB} (borrador)`).check();
  await programs.getByRole("button", { name: "Guardar programas" }).click();
  await expect(programs.getByText("Programas del plan guardados.")).toBeVisible();

  // Prices: under 10 pesos first, then valid ones.
  const prices = page.getByRole("form", { name: "Precios del plan" });
  await prices.getByLabel("Mensual · Tarjeta (pago único) (MXN)").fill("5");
  await prices.getByRole("button", { name: "Guardar precios" }).click();
  await expect(prices.getByText("El precio mínimo es de $10 MXN.")).toBeVisible();
  await prices.getByLabel("Mensual · Tarjeta (pago único) (MXN)").fill("990");
  await prices.getByLabel("Anual · Transferencia (MXN)").fill("9990.50");
  await prices.getByRole("button", { name: "Guardar precios" }).click();
  await expect(prices.getByText("Precios guardados.")).toBeVisible();

  // On sale.
  const data = page.getByRole("form", { name: "Datos del plan" });
  await data.getByLabel("A la venta").check();
  await data.getByRole("button", { name: "Guardar plan" }).click();
  await expect(data.getByText("Plan guardado.")).toBeVisible();

  await page.goto("/admin/membresias");
  const row = page.getByRole("list", { name: "Planes" }).getByRole("listitem").filter({ hasText: planTitle });
  await expect(row).toContainText("A la venta");
  await expect(row).toContainText("2 programas");
  await expect(row).toContainText("Mensual · Tarjeta (pago único)");

  // A pending membership transfer (as request_membership_transfer leaves it), confirmed in Pagos.
  const studentEmail = uniqueEmail("mem-student");
  await createStudent(studentEmail);
  const reference = `MS-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
  runSqlForEmail(
    `insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
     select (select id from auth.users where email = :'email'), id, 'annual', 'transfer', 'transfer', '${reference}', 9990.50
     from public.membership_plans where title = '${planTitle}';`,
    studentEmail,
  );
  await page.goto("/admin/pagos");
  const pending = page.getByRole("list", { name: "Transferencias de membresía pendientes" });
  const pendingRow = pending.getByRole("listitem").filter({ hasText: reference });
  await expect(pendingRow).toContainText(studentEmail);
  await expect(pendingRow).toContainText(planTitle);
  await pendingRow.getByRole("button", { name: "Recibido" }).click();
  await expect(pending.getByRole("listitem").filter({ hasText: reference })).toHaveCount(0);
  const recent = page.getByRole("list", { name: "Pagos de membresía recientes" });
  await expect(recent.getByRole("listitem").filter({ hasText: reference })).toContainText("Pagado");
});

test("a plan with memberships cannot be deleted, an empty one can", async ({ page }) => {
  const suffix = Math.random().toString(16).slice(2, 8);
  const studentEmail = uniqueEmail("mem-del");
  await createStudent(studentEmail);
  runSqlForEmail(
    `with p as (insert into public.membership_plans (title) values ('Con socias ${suffix}') returning id)
     insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
     select (select id from auth.users where email = :'email'), id, 'monthly', 'card', current_date, current_date + 30 from p;
     insert into public.membership_plans (title) values ('Vacío ${suffix}');`,
    studentEmail,
  );
  await signInAsCoach(page);
  await page.goto("/admin/membresias");
  page.on("dialog", (dialog) => dialog.accept());

  await page.getByRole("link", { name: `Con socias ${suffix}` }).click();
  await page.getByRole("button", { name: "Borrar plan" }).click();
  await expect(page.getByText("No se puede borrar: hay membresías de este plan.")).toBeVisible();

  await page.goto("/admin/membresias");
  await page.getByRole("link", { name: `Vacío ${suffix}` }).click();
  await page.getByRole("button", { name: "Borrar plan" }).click();
  await expect(page).toHaveURL("/admin/membresias");
  await expect(page.getByRole("link", { name: `Vacío ${suffix}` })).toHaveCount(0);
});
