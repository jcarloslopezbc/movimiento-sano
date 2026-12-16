import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The student library screen ("Biblioteca Terapéutica" in the Stitch project).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run library e2e tests");

const PASSWORD = "biblioteca de prueba 2026";

// Covers come from Bunny's CDN, answered here by page.route; requests made through the PWA service
// worker would bypass it.
test.use({ serviceWorkers: "block" });

function answerOnboarding(email: string) {
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

function enroll(email: string) {
  const slug = uniqueEmail("bib").split("@")[0]!.toLowerCase();
  runSqlForEmail(
    `insert into public.programs (slug, title, kind, duration_weeks, is_published) values ('${slug}', 'Programa ${slug}', 'core_sano', 48, true);
     insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p where u.email = :'email' and p.slug = '${slug}';`,
    email,
  );
}

// A category named after the test (the library is shared by every test and the coach CMS e2e
// reorders categories), with three items that have unique zones and conditions.
function seedLibrary(tag: string) {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  runSqlForEmail(
    `with cats as (insert into public.library_categories (name) values ('Faja ${tag}'), ('Hipo ${tag}') returning id, name),
          v as (insert into public.videos (provider, provider_id, title, duration_seconds, thumbnail_file_name) values
                  ('bunny', '${ids[0]}', 'Descarga lumbar ${tag}', 900, 'thumbnail_e2e.jpg'),
                  ('bunny', '${ids[1]}', 'Hipopresivos base ${tag}', 1440, null),
                  ('bunny', '${ids[2]}', 'Cadera 90-90 ${tag}', null, null) returning id, title),
          i as (insert into public.library_items (video_id, level, body_zones, conditions, when_to_use_md)
                select id, l::public.training_level, string_to_array(z, ','), string_to_array(k, ','), w
                  from v join (values
                    ('Descarga lumbar ${tag}', 'basic', 'Lumbar ${tag}', 'Posparto ${tag}', 'Al terminar tren inferior ${tag}'),
                    ('Hipopresivos base ${tag}', 'basic', 'Suelo pélvico ${tag}', 'Posparto ${tag}', null),
                    ('Cadera 90-90 ${tag}', 'intermediate', 'Cadera ${tag}', '', null)
                  ) x(t, l, z, k, w) on x.t = v.title
                returning id, video_id)
     insert into public.library_item_categories (library_item_id, category_id)
     select i.id, c.id from i join v on v.id = i.video_id
       join cats c on c.name = case when v.title like 'Descarga%' then 'Faja ${tag}' else 'Hipo ${tag}' end;`,
    "unused@example.com",
  );
  return ids;
}

// A category with an exercise (linked first) and a video: the student sees the video first.
function seedMixedCategory(tag: string) {
  const [videoId, demoId] = [randomUUID(), randomUUID()];
  runSqlForEmail(
    `with c as (insert into public.library_categories (name) values ('Mixta ${tag}') returning id),
          d as (insert into public.videos (provider, provider_id, title) values ('bunny', '${demoId}', 'Demo puente ${tag}') returning id),
          e as (insert into public.exercises (name, demo_video_id, cues_md, muscle_groups, equipment)
                select 'Puente ${tag}', d.id, 'Aprieta el glúteo ${tag}', '{Glúteo}', '{Banda}' from d returning id),
          l as (insert into public.exercise_library_categories (exercise_id, category_id) select e.id, c.id from e, c),
          v as (insert into public.videos (provider, provider_id, title, duration_seconds) values ('bunny', '${videoId}', 'Video mixto ${tag}', 600) returning id),
          i as (insert into public.library_items (video_id) select id from v returning id)
     insert into public.library_item_categories (library_item_id, category_id) select i.id, c.id from i, c;`,
    "unused@example.com",
  );
  return demoId;
}

test("a student browses the library, filters it and plays a video", async ({ page }) => {
  const email = uniqueEmail("biblioteca");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  enroll(email);
  const tag = Math.random().toString(36).slice(2, 8);
  const [lumbar, hypo, hip] = seedLibrary(tag);
  // Bunny's CDN stand-in: covers load, except the hip video's, which is missing.
  const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  await page.route("https://vz-e2e.b-cdn.net/**", (route) =>
    route.request().url().includes(hip!) ? route.fulfill({ status: 404 }) : route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }),
  );
  await signInWithPassword(page, email, PASSWORD);

  // The bottom navigation reaches the screen.
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Biblioteca" }).click();
  await expect(page).toHaveURL(/\/app\/biblioteca$/);
  await expect(page.getByRole("heading", { level: 1, name: "Biblioteca Terapéutica" })).toBeVisible();

  const card = (title: string) => page.getByRole("listitem").filter({ hasText: `${title} ${tag}` });
  await expect(card("Descarga lumbar")).toBeVisible();
  await expect(card("Descarga lumbar")).toContainText(`Faja ${tag}`);
  await expect(card("Descarga lumbar")).toContainText("Básico");
  await expect(card("Descarga lumbar")).toContainText("15 min");
  await expect(card("Descarga lumbar")).toContainText(`Cuándo usarlo: Al terminar tren inferior ${tag}`);
  await expect(card("Hipopresivos base")).toContainText(`Hipo ${tag}`);
  await expect(card("Hipopresivos base")).toContainText("24 min");
  await expect(card("Cadera 90-90")).toContainText(`Hipo ${tag}`);

  // Each card shows its Bunny cover: the stored file name, or Bunny's default; a missing one is hidden.
  await expect(card("Descarga lumbar").locator("img")).toHaveAttribute("src", `https://vz-e2e.b-cdn.net/${lumbar}/thumbnail_e2e.jpg`);
  await expect(card("Hipopresivos base").locator("img")).toHaveAttribute("src", `https://vz-e2e.b-cdn.net/${hypo}/thumbnail.jpg`);
  // Covers load lazily: bring the card on screen first.
  await card("Descarga lumbar").locator("img").scrollIntoViewIfNeeded();
  await expect.poll(() => card("Descarga lumbar").locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
  await card("Cadera 90-90").scrollIntoViewIfNeeded();
  await expect(card("Cadera 90-90").locator("img")).toHaveCount(0);

  // Category tabs, built from the coach's categories.
  await page.getByRole("tab", { name: `Hipo ${tag}`, exact: true }).click();
  await expect(card("Cadera 90-90")).toBeVisible();
  await expect(card("Hipopresivos base")).toBeVisible();
  await expect(card("Descarga lumbar")).toHaveCount(0);
  await page.getByRole("tab", { name: "Todos", exact: true }).click();
  await expect(card("Descarga lumbar")).toBeVisible();

  // Quick filters: level, zone and condition.
  const level = page.getByRole("button", { name: "Nivel: Intermedio" });
  await level.click();
  await expect(level).toHaveAttribute("aria-pressed", "true");
  await expect(card("Cadera 90-90")).toBeVisible();
  await expect(card("Descarga lumbar")).toHaveCount(0);
  await level.click();
  await page.getByRole("button", { name: `Condición: Posparto ${tag}` }).click();
  await expect(card("Descarga lumbar")).toBeVisible();
  await expect(card("Hipopresivos base")).toBeVisible();
  await expect(card("Cadera 90-90")).toHaveCount(0);
  await page.getByRole("button", { name: `Zona: Lumbar ${tag}` }).click();
  await expect(card("Hipopresivos base")).toHaveCount(0);
  await expect(card("Descarga lumbar")).toBeVisible();
  await page.getByRole("button", { name: "Quitar filtros" }).click();

  // Search ignores case and accents.
  await page.getByRole("searchbox", { name: "Buscar en la biblioteca" }).fill(`SUELO PELVICO ${tag}`);
  await expect(card("Hipopresivos base")).toBeVisible();
  await expect(card("Descarga lumbar")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar en la biblioteca" }).fill(`sin resultados ${tag}`);
  await expect(page.getByText("No hay videos con esos filtros")).toBeVisible();
  await page.getByRole("button", { name: "Quitar filtros" }).click();

  // Opening a video shows the player; closing it removes the embed.
  await page.getByRole("searchbox", { name: "Buscar en la biblioteca" }).fill(tag);
  await card("Descarga lumbar").getByRole("button", { name: `Ver ${"Descarga lumbar"} ${tag}` }).click();
  await expect(page.getByTitle(`Descarga lumbar ${tag}`)).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${lumbar}?preload=false`);
  await page.getByRole("button", { name: "Cerrar video" }).click();
  await expect(page.getByTitle(`Descarga lumbar ${tag}`)).toHaveCount(0);
  await card("Hipopresivos base").getByRole("button", { name: `Ver Hipopresivos base ${tag}` }).click();
  await expect(page.getByTitle(`Hipopresivos base ${tag}`)).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${hypo}?preload=false`);
});

test("a category shows its videos first and then its exercises, and an exercise opens its demo", async ({ page }) => {
  const email = uniqueEmail("biblioteca-mixta");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  enroll(email);
  const tag = Math.random().toString(36).slice(2, 8);
  const demo = seedMixedCategory(tag);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/biblioteca");

  await page.getByRole("tab", { name: `Mixta ${tag}`, exact: true }).click();
  const cards = page.getByRole("tabpanel").getByRole("listitem");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText(`Video mixto ${tag}`);
  await expect(cards.nth(1)).toContainText(`Puente ${tag}`);
  await expect(cards.nth(1)).toContainText("Glúteo");
  await expect(cards.nth(1)).toContainText("Banda");

  // The exercise card opens its demo video with the cues.
  await cards.nth(1).getByRole("button", { name: `Ver Puente ${tag}` }).click();
  await expect(page.getByTitle(`Puente ${tag}`)).toHaveAttribute("src", `https://player.mediadelivery.net/embed/79941/${demo}?preload=false`);
  await expect(page.getByText(`Aprieta el glúteo ${tag}`)).toBeVisible();
});

test("a student without an enrollment is sent to the purchase", async ({ page }) => {
  const email = uniqueEmail("biblioteca-vacia");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/biblioteca");
  await expect(page.getByRole("heading", { level: 1, name: "Biblioteca Terapéutica" })).toBeVisible();
  await expect(page.getByText("La biblioteca es parte de tu programa")).toBeVisible();
  await expect(page.getByRole("link", { name: "Comprar un programa" }).last()).toHaveAttribute("href", "/app/compra");
});
