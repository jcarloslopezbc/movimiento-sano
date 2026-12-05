import { expect, type Page, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The coach's assistant (odd/tasks/e11-assistant.md S1, S4, S6, S9). The model is the OpenRouter mock
// (e2e/openrouter-mock.mjs): "lista programas" calls list_programs, "publica <id>" proposes publishing,
// "límite" answers 429.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run assistant e2e tests");

const PASSWORD = "asistente de prueba 2026";

async function signInAs(page: Page, role: "coach" | "student") {
  const email = uniqueEmail(`asistente-${role}`);
  await createUserWithPassword(email, PASSWORD);
  if (role === "coach") {
    runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  }
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

function seedUnpublishedProgram(published = false) {
  const tag = Math.random().toString(16).slice(2, 10);
  const slug = `asistente-e2e-${tag}`;
  const title = `Programa asistente ${tag}`;
  const id = runSqlForEmail(
    `insert into public.programs (slug, title, kind, duration_weeks, is_published) values ('${slug}', '${title}', 'annual_guide', 48, ${published}) returning id;`,
    "unused@example.com",
  )
    .split("\n")[0]!
    .trim();
  return { id, slug, title, tag };
}

async function send(page: Page, text: string) {
  await page.getByLabel("Mensaje para el asistente").fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
}

test("the coach asks for the programs and sees the reply and the tool step", async ({ page }) => {
  await signInAs(page, "coach");
  await page.goto("/admin/asistente");
  await expect(page.getByRole("heading", { level: 1, name: "Asistente" })).toBeVisible();
  const tag = Math.random().toString(16).slice(2, 8);

  await send(page, `lista programas ${tag}`);

  const thread = page.getByRole("log");
  await expect(thread.getByText("Consultó programas")).toBeVisible();
  await expect(thread.getByText("Estos son tus programas.")).toBeVisible();

  // The conversation was stored: it is in the list after a reload and its thread comes back.
  await page.reload();
  const link = page.getByRole("navigation", { name: "Conversaciones" }).getByRole("link", { name: new RegExp(`lista programas ${tag}`) });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole("log").getByText("Estos son tus programas.")).toBeVisible();
});

test("publishing needs the coach's confirmation and is audited", async ({ page }) => {
  const program = seedUnpublishedProgram();
  await signInAs(page, "coach");
  await page.goto("/admin/asistente");

  await send(page, `publica el programa ${program.id}`);

  const card = page.getByRole("group", { name: "Propuesta del asistente" });
  await expect(card).toContainText(`Publicar el programa «${program.title}»`);
  // Nothing ran yet.
  expect(runSqlForEmail(`select is_published from public.programs where slug = '${program.slug}';`, "unused@example.com")).toBe("f");

  await card.getByRole("button", { name: "Confirmar" }).click();
  await expect(card).toContainText("Listo: el cambio se aplicó.");
  await expect(card.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Descartar" })).toBeDisabled();

  expect(runSqlForEmail(`select is_published from public.programs where slug = '${program.slug}';`, "unused@example.com")).toBe("t");
  const statuses = runSqlForEmail(
    `select string_agg(status, ',' order by created_at) from public.agent_actions where tool = 'publish_program' and input->>'programId' = '${program.id}';`,
    "unused@example.com",
  );
  expect(statuses).toContain("confirmed");
});

test("editing a published program needs the coach's confirmation (S6b)", async ({ page }) => {
  const program = seedUnpublishedProgram(true);
  const newTitle = `Renombrado ${program.tag}`;
  const titleOf = () => runSqlForEmail(`select title from public.programs where slug = '${program.slug}';`, "unused@example.com");
  await signInAs(page, "coach");
  await page.goto("/admin/asistente");

  await send(page, `renombra el programa ${program.id} a ${newTitle}`);

  const card = page.getByRole("group", { name: "Propuesta del asistente" });
  await expect(card).toContainText(`Editar el programa publicado «${program.title}»`);
  await expect(card).toContainText(newTitle);
  expect(titleOf()).toBe(program.title);

  await card.getByRole("button", { name: "Confirmar" }).click();
  await expect(card).toContainText("Listo: el cambio se aplicó.");
  expect(titleOf()).toBe(newTitle);
});

test("a rejected proposal changes nothing", async ({ page }) => {
  const program = seedUnpublishedProgram();
  await signInAs(page, "coach");
  await page.goto("/admin/asistente");
  await send(page, `publica el programa ${program.id}`);
  const card = page.getByRole("group", { name: "Propuesta del asistente" });
  await card.getByRole("button", { name: "Descartar" }).click();
  await expect(card).toContainText("Descartaste el cambio");
  expect(runSqlForEmail(`select is_published from public.programs where slug = '${program.slug}';`, "unused@example.com")).toBe("f");
});

test("an exhausted model shows the rate-limit banner", async ({ page }) => {
  await signInAs(page, "coach");
  await page.goto("/admin/asistente");
  await send(page, "límite");
  await expect(page.getByRole("alert").filter({ hasText: "Se agotó el uso del modelo por ahora. Inténtalo más tarde." })).toBeVisible();
});

test("a student gets no assistant, neither the page nor the API", async ({ page, request }) => {
  await signInAs(page, "student");
  await page.goto("/admin/asistente");
  await expect(page).toHaveURL(/\/app/);
  const response = await page.request.post("/api/admin/assistant", { data: { text: "hola" } });
  expect(response.status()).toBe(403);
  const decision = await page.request.post("/api/admin/assistant/actions/00000000-0000-4000-8000-000000000000", { data: { decision: "confirm" } });
  expect(decision.status()).toBe(403);
  // Without a session either.
  const anonymous = await request.post("/api/admin/assistant", { data: { text: "hola" } });
  expect(anonymous.status()).toBe(401);
});
