import { expect, type Page, test } from "@playwright/test";

import { createStudent, createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Dashboard messages (push-notifications T9b: S3): the staff composer with its audience preview,
// the two-step schedule and the cancel while the row is still scheduled.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run the mensajes e2e tests");

const PASSWORD = "mensajes del equipo 2026";
test.describe.configure({ mode: "serial" });

async function signInAsCoach(page: Page) {
  const email = uniqueEmail("mensajes-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

test("the composer previews the audience, schedules a message and cancels it", async ({ page }) => {
  await createStudent(uniqueEmail("mensajes-alumna"));
  await signInAsCoach(page);
  await page.goto("/admin/mensajes");

  await expect(page.getByRole("heading", { level: 1, name: "Mensajes" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menú del panel" });
  await expect(nav.getByRole("link", { name: "Mensajes" })).toHaveAttribute("aria-current", "page");

  const form = page.getByRole("form", { name: "Nuevo mensaje" });

  // The copy first: every edit invalidates a preview, so the two steps run in order.
  await form.getByLabel("Título").fill("Clase especial");
  await form.getByLabel("Mensaje").fill("Este sábado la clase empieza a las 9.");

  // "Todas las alumnas": the created student makes the count at least one (other suites may have
  // created more).
  await form.getByLabel("Para quién").selectOption({ label: "Todas las alumnas" });
  await form.getByRole("button", { name: "Ver audiencia" }).click();
  await expect(form.getByText(/Se enviaría a \d+ alumn/)).toBeVisible();

  // Program far enough in the future that the every-minute cron never sends it during the test.
  await form.getByRole("radio", { name: "Programar" }).check();
  await form.getByLabel("Cuándo (hora de la Ciudad de México)").fill("2030-06-15T09:00");

  // The send stays locked until the preview was seen and confirmed.
  await expect(form.getByRole("button", { name: "Programar mensaje" })).toBeDisabled();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Programar mensaje" }).click();
  await expect(form.getByText(/Mensaje programado para el 15 de junio de 2030/)).toBeVisible();

  const history = page.getByRole("list", { name: "Historial de mensajes" });
  const row = history.getByRole("listitem").filter({ hasText: "Clase especial" });
  await expect(row).toContainText("Programado");
  await expect(row).toContainText("Todas las alumnas");

  page.on("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Cancelar" }).click();
  await expect(row).toContainText("Cancelado");
  await expect(row.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
});
