import { expect, type Page, test } from "@playwright/test";

import { createStudent, createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Payments panel (odd/tasks/e3-payments.md T5: S4 pending transfers, S8 transfer details).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run payments admin e2e tests");

const PASSWORD = "panel del equipo 2026";

async function signInAsCoach(page: Page) {
  const email = uniqueEmail("pay-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

test("a coach saves the transfer details, sees a pending transfer and marks it received", async ({ page }) => {
  const studentEmail = uniqueEmail("pay-student");
  await createStudent(studentEmail);
  const reference = `MS-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
  // A pending transfer as request_transfer would leave it, inserted as postgres for this student.
  runSqlForEmail(
    `with p as (
       insert into public.programs (slug, title, kind, duration_weeks, is_published)
       values ('pay-e2e-' || lower('${reference}'), 'Programa pagos e2e', 'annual_guide', 48, true) returning id
     ), b as (
       -- A program with no blocks has nothing to sell: marking the transfer received would leave it to refund.
       insert into public.blocks (program_id, position, title) select id, g, 'Bloque ' || g from p, generate_series(1, 12) g
     ), o as (
       insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active)
       select id, 'Bimestre', 1, 990, 6, true from p returning id, program_id
     )
     insert into public.payments (user_id, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn)
     select (select id from auth.users where email = :'email'), o.program_id, o.id, 1, 6, 'transfer', '${reference}', 990 from o;`,
    studentEmail,
  );

  await signInAsCoach(page);
  await page.goto("/admin/pagos");

  // Transfer details: invalid first, then saved.
  const form = page.getByRole("form", { name: "Datos de transferencia" });
  await form.getByLabel("CLABE").fill("123");
  await form.getByRole("button", { name: "Guardar datos" }).click();
  await expect(form.getByText("La CLABE tiene 18 dígitos.")).toBeVisible();
  await form.getByLabel("CLABE").fill("012180001234567891");
  await form.getByLabel("Banco").fill("BBVA");
  await form.getByLabel("Destinatario").fill("Movimiento Sano");
  await form.getByLabel("Aceptar pagos por transferencia").check();
  await form.getByRole("button", { name: "Guardar datos" }).click();
  await expect(form.getByText("Datos de transferencia guardados.")).toBeVisible();

  // The pending transfer, marked received.
  const pending = page.getByRole("list", { name: "Transferencias pendientes" });
  const row = pending.getByRole("listitem").filter({ hasText: reference });
  await expect(row).toContainText(studentEmail);
  await expect(row).toContainText("Programa pagos e2e");
  await row.getByRole("button", { name: "Recibido" }).click();
  await expect(pending.getByRole("listitem").filter({ hasText: reference })).toHaveCount(0);

  const recent = page.getByRole("list", { name: "Pagos recientes" });
  await expect(recent.getByRole("listitem").filter({ hasText: reference })).toContainText("Pagado");
});
