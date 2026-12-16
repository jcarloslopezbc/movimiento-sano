import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Program welcome (odd/tasks/e14-wix-parity.md S2): the coach writes the welcome and "Lo que
// necesitas" in the CMS; an enrolled student opens it from Today.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run welcome e2e tests");

const PASSWORD = "bienvenida de prueba 2026";

function program(): { slug: string; video: string } {
  const slug = uniqueEmail("bienvenida").split("@")[0]!.toLowerCase();
  const video = randomUUID();
  runSqlForEmail(
    `with v as (insert into public.videos (provider, provider_id, title) values ('bunny', '${video}', 'Introducción ${slug}') returning id)
     insert into public.programs (slug, title, kind, duration_weeks, is_published, welcome_video_id)
     select '${slug}', 'Mujer Fuerte ${slug}', 'core_sano', 48, true, id from v;`,
    "",
  );
  return { slug, video };
}

async function signIn(page: import("@playwright/test").Page, role: "coach" | "student", slug?: string) {
  const email = uniqueEmail(`bienvenida-${role}`);
  await createUserWithPassword(email, PASSWORD);
  if (role === "coach") runSqlForEmail(`update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`, email);
  else {
    runSqlForEmail(
      `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
       select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';
       ${slug ? `insert into public.enrollments (user_id, program_id, status, starts_on, source)
       select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
         from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';` : ""}`,
      email,
    );
  }
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

test("the coach writes the welcome and the equipment, and an enrolled student reads them", async ({ page, browser }) => {
  const { slug, video } = program();
  await signIn(page, "coach");
  const programId = runSqlForEmail(`select id from public.programs where slug = '${slug}';`, "");
  await page.goto(`/admin/programas/${programId}`);

  await expect(page.getByText(`Introducción ${slug}`)).toBeVisible();
  const text = page.getByRole("form", { name: "Texto de bienvenida" });
  await text.getByRole("textbox", { name: "Texto de bienvenida", exact: true }).fill("¡Hola! **Gracias** por dejarme ser parte de este cambio.");
  await text.getByRole("button", { name: "Guardar bienvenida" }).click();
  await expect(text.getByText("Listo. Guardamos la bienvenida.")).toBeVisible();

  const add = page.getByRole("form", { name: "Agregar artículo" });
  await add.getByLabel("Artículo").fill("Aro de pilates");
  await add.getByLabel("Enlace del producto (opcional)").fill("javascript:alert(1)");
  await add.getByRole("button", { name: "Agregar artículo" }).click();
  await expect(add.getByText("Usa un enlace que empiece con https:// (o déjalo vacío).")).toBeVisible();
  await add.getByLabel("Enlace del producto (opcional)").fill("https://amzn.to/40mD3wv");
  await add.getByRole("button", { name: "Agregar artículo" }).click();
  await expect(page.getByRole("form", { name: "Artículo Aro de pilates" })).toBeVisible();
  const second = page.getByRole("form", { name: "Agregar artículo" });
  await second.getByLabel("Artículo").fill("Ligas de tela");
  await second.getByRole("button", { name: "Agregar artículo" }).click();
  await expect(page.getByRole("form", { name: "Artículo Ligas de tela" })).toBeVisible();

  const student = await browser.newPage();
  await signIn(student, "student", slug);
  await student.getByRole("link", { name: /Bienvenida y lo que necesitas/ }).click();
  await expect(student).toHaveURL("/app/bienvenida");
  await expect(student.getByRole("heading", { level: 1, name: "Bienvenida" })).toBeVisible();
  await expect(student.getByTitle(`Introducción ${slug}`)).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${video}?preload=false`);
  await expect(student.getByText("Gracias", { exact: true })).toBeVisible();
  const items = student.getByRole("list", { name: "Lo que necesitas" }).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Aro de pilates");
  const link = items.nth(0).getByRole("link", { name: /Ver producto/ });
  await expect(link).toHaveAttribute("href", "https://amzn.to/40mD3wv");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer sponsored");
  await expect(items.nth(1).getByRole("link")).toHaveCount(0);

  await page.getByRole("form", { name: "Artículo Ligas de tela" }).getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByRole("form", { name: "Artículo Ligas de tela" })).toHaveCount(0);
  await student.reload();
  await expect(student.getByRole("list", { name: "Lo que necesitas" }).getByRole("listitem")).toHaveCount(1);
  await student.close();
});

test("a student without a welcome sees no link and is sent back to Today", async ({ page }) => {
  await signIn(page, "student");
  await expect(page.getByRole("link", { name: /Bienvenida y lo que necesitas/ })).toHaveCount(0);
  await page.goto("/app/bienvenida");
  await expect(page).toHaveURL("/app");
});
