import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, signInWithPassword, uniqueEmail } from "./support";

const PASSWORD = "contrasena-segura-123";

// technique_review_settings is one shared row: every test that writes it lives in this file, run in order.
test.describe.configure({ mode: "serial" });

function resetSettings() {
  runSqlForEmail(`update public.technique_review_settings set price_mxn = 350, is_active = false;`, "");
}

test("a coach sets the review price and puts it on sale", async ({ page }) => {
  const email = uniqueEmail("revision-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  try {
    await signInWithPassword(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/(app|admin)/);

    await page.goto("/admin");
    await page.getByRole("link", { name: "Revisiones", exact: true }).first().click();
    await expect(page).toHaveURL("/admin/revisiones");
    await expect(page.getByRole("heading", { level: 1, name: "Revisiones de técnica" })).toBeVisible();

    await page.getByLabel("Precio por revisión (MXN)").fill("5");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Escribe un precio entre $10 y $99,999.99, por ejemplo 350.")).toBeVisible();

    await page.getByLabel("Precio por revisión (MXN)").fill("$1,250.50");
    await page.getByLabel("A la venta").check();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Listo. Guardamos el precio de la revisión.")).toBeVisible();
    expect(runSqlForEmail(`select price_mxn || '|' || is_active from public.technique_review_settings;`, email)).toBe("1250.50|true");
  } finally {
    resetSettings();
  }
});

test("a student opening /admin/revisiones is sent back to the app", async ({ page }) => {
  const email = uniqueEmail("revision-alumna");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app/);
  await page.goto("/admin/revisiones");
  await expect(page).toHaveURL("/app");
});

test("a student sees the review offer, and a paid review waits for her video", async ({ page }) => {
  const email = uniqueEmail("revision-compra");
  await createUserWithPassword(email, PASSWORD);
  try {
    runSqlForEmail(`update public.technique_review_settings set price_mxn = 350, is_active = true;`, email);
    await signInWithPassword(page, email, PASSWORD);
    await expect(page).toHaveURL("/app");
    await page.getByRole("link", { name: /Revisión de técnica/ }).click();
    await expect(page).toHaveURL("/app/revisiones");
    await expect(page.getByRole("heading", { level: 1, name: "Revisión de técnica" })).toBeVisible();
    await expect(page.getByText("$350.00 por revisión")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pagar revisión con tarjeta" })).toBeVisible();
    await expect(page.getByText("Aún no tienes revisiones.")).toBeVisible();

    // The Stripe webhook records the payment (unit-tested); here the database call it makes.
    runSqlForEmail(
      `select public.record_technique_review_payment('cs_e2e_' || gen_random_uuid(), (select id from auth.users where email = :'email'), 35000);`,
      email,
    );
    await page.goto("/app/revisiones?pago=exito");
    await expect(page.getByRole("status")).toContainText("Recibimos tu pago.");
    await expect(page.getByText("Falta tu video")).toBeVisible();

    runSqlForEmail(`update public.technique_review_settings set is_active = false;`, email);
    await page.reload();
    await expect(page.getByText("Por ahora las revisiones no están a la venta.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pagar revisión con tarjeta" })).toHaveCount(0);
  } finally {
    resetSettings();
  }
});

test("a student uploads the video of a paid review and it goes to the coach", async ({ page }) => {
  const email = uniqueEmail("revision-video");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `select public.record_technique_review_payment('cs_e2e_' || gen_random_uuid(), (select id from auth.users where email = :'email'), 35000);`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/revisiones");
  await expect(page.getByText("Falta tu video")).toBeVisible();

  const form = page.getByRole("form", { name: "Enviar video" });
  await form.getByRole("button", { name: "Enviar video" }).click();
  await expect(form.getByText("Escribe qué ejercicio es (hasta 200 caracteres).")).toBeVisible();

  await form.getByLabel("¿Qué ejercicio es?").fill("Sentadilla búlgara");
  await form.getByLabel("Nota para tu coach (opcional)").fill("Siento la rodilla derecha.");
  await form.getByLabel("Video").setInputFiles({ name: "sentadilla.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(256 * 1024, 1) });
  await form.getByRole("button", { name: "Enviar video" }).click();

  await expect(page.getByText("En revisión")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("form", { name: "Enviar video" })).toHaveCount(0);
  expect(
    runSqlForEmail(
      `select status || '|' || exercise || '|' || note || '|' || (video_provider_id is not null) || '|' || (due_at > submitted_at)
         from public.technique_reviews where user_id = (select id from auth.users where email = :'email');`,
      email,
    ),
  ).toBe("submitted|Sentadilla búlgara|Siento la rodilla derecha.|true|true");
});

function submittedReview(email: string, exercise: string, due: string) {
  runSqlForEmail(
    `select public.record_technique_review_payment('cs_e2e_' || gen_random_uuid(), (select id from auth.users where email = :'email'), 35000);
     update public.technique_reviews
        set video_provider_id = gen_random_uuid()::text, video_library_id = '88888', status = 'submitted',
            exercise = '${exercise}', submitted_at = now() - interval '4 days', due_at = ${due}
      where user_id = (select id from auth.users where email = :'email') and status = 'awaiting_upload';`,
    email,
  );
}

test("a late review shows as still in process, and the coach answers it from the inbox", async ({ browser }) => {
  const studentEmail = uniqueEmail("revision-tarde");
  const coachEmail = uniqueEmail("revision-coach-inbox");
  await createUserWithPassword(studentEmail, PASSWORD);
  await createUserWithPassword(coachEmail, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    coachEmail,
  );
  const exercise = `Hip thrust ${Date.now()}`;
  submittedReview(studentEmail, exercise, "now() - interval '1 hour'");

  const student = await browser.newPage();
  await signInWithPassword(student, studentEmail, PASSWORD);
  await expect(student).toHaveURL("/app");
  await student.goto("/app/revisiones");
  await expect(student.getByText("Sigue en proceso", { exact: true })).toBeVisible();
  await expect(student.getByText("Tu revisión sigue en proceso. Tu coach te responderá en cuanto termine de revisarla.")).toBeVisible();

  const coach = await browser.newPage();
  await signInWithPassword(coach, coachEmail, PASSWORD);
  await expect(coach).toHaveURL(/\/(app|admin)/);
  await coach.goto("/admin/revisiones");
  const form = coach.getByRole("form", { name: `Responder: ${exercise}` });
  const item = coach.getByRole("listitem").filter({ has: form });
  await expect(item.getByText("Vencida")).toBeVisible();
  await expect(item.getByText(studentEmail)).toBeVisible();
  await expect(item.locator("iframe")).toHaveAttribute("src", /player\.mediadelivery\.net\/embed\/88888\//);

  await form.getByRole("button", { name: "Enviar respuesta" }).click();
  await expect(form.getByText("Escribe la respuesta (hasta 4000 caracteres).")).toBeVisible();
  const answer = `Empuja con los talones y aprieta al final (${exercise}).`;
  await form.getByLabel("Tu respuesta").fill(answer);
  await form.getByRole("button", { name: "Enviar respuesta" }).click();
  // The answered review leaves the pending list (with its form) and shows under "Respondidas".
  await expect(coach.getByRole("form", { name: `Responder: ${exercise}` })).toHaveCount(0);
  await expect(coach.getByText(answer)).toBeVisible();
  expect(
    runSqlForEmail(
      `select status from public.technique_reviews where user_id = (select id from auth.users where email = :'email');`,
      studentEmail,
    ),
  ).toBe("answered");

  await student.reload();
  await expect(student.getByText("Respondida")).toBeVisible();
  await expect(student.getByText(answer)).toBeVisible();
});

test("a review within its deadline tells the student when the answer is due", async ({ page }) => {
  const email = uniqueEmail("revision-a-tiempo");
  await createUserWithPassword(email, PASSWORD);
  submittedReview(email, "Plancha", "'2099-01-08 16:00+00'");
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/revisiones");
  await expect(page.getByText("En revisión")).toBeVisible();
  await expect(page.getByText(/Tu coach te responde a más tardar el jueves, 8 de enero, 10:00/)).toBeVisible();
});

test("the daily retention deletes a video 30 days after the answer and keeps the answer", async ({ page, request }) => {
  const email = uniqueEmail("revision-retencion");
  await createUserWithPassword(email, PASSWORD);
  const exercise = `Peso muerto ${Date.now()}`;
  submittedReview(email, exercise, "now() - interval '35 days'");
  runSqlForEmail(
    `update public.technique_reviews set status = 'answered', answer = 'Espalda neutra.', answered_at = now() - interval '31 days'
      where user_id = (select id from auth.users where email = :'email');`,
    email,
  );

  expect((await request.get("/api/cron/review-videos")).status()).toBe(401);
  // Other tests' expired videos may be purged in the same run; the mock no longer has any of them,
  // so each one counts as deleted.
  const response = await request.get("/api/cron/review-videos", { headers: { authorization: "Bearer e2e-cron-secret" } });
  expect(response.status()).toBe(200);
  expect((await response.json()).failed).toBe(0);
  expect(
    runSqlForEmail(
      `select (video_deleted_at is not null) || '|' || answer from public.technique_reviews where user_id = (select id from auth.users where email = :'email');`,
      email,
    ),
  ).toBe("true|Espalda neutra.");

  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
  await page.goto("/app/revisiones");
  await expect(page.getByText("Espalda neutra.")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});
