import { expect, type Page, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// Content CMS for programs, blocks and weeks (docs/technical-spec.md §7; odd/tasks/e2-content.md T3).
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run CMS e2e tests");

const PASSWORD = "panel del equipo 2026";

async function signInAsCoach(page: Page) {
  const email = uniqueEmail("cms-coach");
  await createUserWithPassword(email, PASSWORD);
  runSqlForEmail(
    `update public.profiles set role = 'coach' where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");
}

async function createProgram(page: Page, title: string, slug: string) {
  await page.goto("/admin/programas");
  const form = page.getByRole("form", { name: "Nuevo programa" });
  await form.getByLabel("Título").fill(title);
  await form.getByLabel("Identificador").fill(slug);
  await form.getByLabel("Duración en semanas").fill("8");
  await form.getByRole("button", { name: "Crear programa" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

async function createBlock(page: Page, title: string) {
  const form = page.getByRole("form", { name: "Nuevo bloque" });
  await form.getByLabel("Título").fill(title);
  await form.getByRole("button", { name: "Crear bloque" }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(`: ${title}$`) })).toBeVisible();
  await page.getByRole("link", { name: /^←/ }).click();
}

function blockTitles(page: Page) {
  return page.getByRole("list", { name: "Bloques" }).getByRole("link");
}

test("a coach builds a program: invalid fields, blocks, Markdown preview, weeks, reorder and delete", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("prog").split("@")[0]!.toLowerCase();

  // Field errors keep what was typed.
  await page.goto("/admin/programas");
  const form = page.getByRole("form", { name: "Nuevo programa" });
  await form.getByLabel("Título").fill("Programa e2e");
  await form.getByLabel("Identificador").fill("Con Espacios");
  await form.getByLabel("Duración en semanas").fill("0");
  await form.getByRole("button", { name: "Crear programa" }).click();
  await expect(form.getByText("Usa minúsculas, números y guiones (por ejemplo guia-anual).")).toBeVisible();
  await expect(form.getByText("Debe ser al menos 1.")).toBeVisible();
  // A program has no kind (odd/tasks/e25-drop-program-kind.md S1).
  await expect(form.getByLabel("Tipo")).toHaveCount(0);
  await expect(form.getByLabel("Título")).toHaveValue("Programa e2e");

  await createProgram(page, "Programa e2e", slug);
  await createBlock(page, "Fundamentos");
  await createBlock(page, "Fuerza");
  await createBlock(page, "Potencia");
  await expect(blockTitles(page)).toHaveText(["Bloque 1: Fundamentos", "Bloque 2: Fuerza", "Bloque 3: Potencia"]);

  // A taken position is reported on its field.
  const next = page.getByRole("form", { name: "Nuevo bloque" });
  await next.getByLabel("Bloque", { exact: true }).fill("2");
  await next.getByLabel("Título").fill("Repetido");
  await next.getByRole("button", { name: "Crear bloque" }).click();
  await expect(next.getByText("Ese número ya está ocupado en este programa.").first()).toBeVisible();

  // Reorder with the buttons, then by dragging.
  await page.getByRole("button", { name: "Bajar el bloque 1" }).click();
  await expect(blockTitles(page)).toHaveText(["Bloque 1: Fuerza", "Bloque 2: Fundamentos", "Bloque 3: Potencia"]);
  await blockTitles(page).nth(2).dragTo(blockTitles(page).nth(0));
  await expect(blockTitles(page)).toHaveText(["Bloque 1: Potencia", "Bloque 2: Fuerza", "Bloque 3: Fundamentos"]);

  // Block copy in Markdown with preview; raw HTML stays text.
  await blockTitles(page).filter({ hasText: "Fuerza" }).click();
  const block = page.getByRole("form", { name: "Datos del bloque" });
  await block.getByRole("textbox", { name: "Objetivo", exact: true }).fill("Ganar **fuerza** base\n\n- sentadilla\n- peso muerto\n\n<script>alert(1)</script>");
  await block.getByLabel("RPE mínimo").fill("6.5");
  await block.getByLabel("RPE máximo").fill("7");
  await block.getByRole("group", { name: "Modo de Objetivo" }).getByRole("button", { name: "Vista previa" }).click();
  const preview = block.getByTestId("goalMd-preview");
  await expect(preview.locator("strong")).toHaveText("fuerza");
  await expect(preview.getByRole("listitem")).toHaveText(["sentadilla", "peso muerto"]);
  await expect(preview.locator("script")).toHaveCount(0);
  await block.getByRole("button", { name: "Guardar bloque" }).click();
  await expect(block.getByRole("status")).toHaveText("Guardado.");

  // Weeks: create week 1, then delete it.
  const week = page.getByRole("form", { name: "Semana 1" });
  await week.getByRole("textbox", { name: "Enfoque de la semana 1", exact: true }).fill("Control del movimiento");
  await week.getByRole("button", { name: "Crear semana" }).click();
  await expect(week.getByRole("button", { name: "Guardar semana" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("form", { name: "Semana 1" }).getByRole("textbox", { name: "Enfoque de la semana 1", exact: true })).toHaveValue(
    "Control del movimiento",
  );
  await expect(page.getByRole("form", { name: "Datos del bloque" }).getByLabel("RPE mínimo")).toHaveValue("6.5");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar semana 1" }).click();
  await expect(page.getByRole("form", { name: "Semana 1" }).getByRole("button", { name: "Crear semana" })).toBeVisible();
  await expect(
    page.getByRole("form", { name: "Semana 1" }).getByRole("textbox", { name: "Enfoque de la semana 1", exact: true }),
  ).toHaveValue("");

  // Deleting the block returns to the program and renumbers nothing else.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar bloque" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Programa e2e" })).toBeVisible();
  await expect(blockTitles(page)).toHaveText(["Bloque 1: Potencia", "Bloque 3: Fundamentos"]);

  // A taken slug is reported on its field.
  await page.goto("/admin/programas");
  const again = page.getByRole("form", { name: "Nuevo programa" });
  await again.getByLabel("Título").fill("Otro");
  await again.getByLabel("Identificador").fill(slug);
  await again.getByLabel("Duración en semanas").fill("8");
  await again.getByRole("button", { name: "Crear programa" }).click();
  await expect(again.getByText("Ya existe un programa con ese identificador.").first()).toBeVisible();
});

test("a failed save keeps the chosen options, and the next save stores them", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("opciones").split("@")[0]!.toLowerCase();
  await page.goto("/admin/programas");
  const form = page.getByRole("form", { name: "Nuevo programa" });
  await form.getByLabel("Título").fill("Opciones");
  await form.getByLabel("Identificador").fill("Mal Slug");
  await form.getByLabel("Semanas por bloque").selectOption({ label: "8 semanas" });
  await form.getByLabel("Duración en semanas").fill("8");
  await form.getByRole("button", { name: "Crear programa" }).click();
  await expect(form.getByText("Usa minúsculas, números y guiones (por ejemplo guia-anual).")).toBeVisible();
  await expect(form.getByLabel("Semanas por bloque")).toHaveValue("8");

  await form.getByLabel("Identificador").fill(slug);
  await form.getByRole("button", { name: "Crear programa" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Opciones" })).toBeVisible();
  await createBlock(page, "Descarga");
  await blockTitles(page).first().click();
  const block = page.getByRole("form", { name: "Datos del bloque" });
  await block.getByLabel("Regla de progresión").selectOption("deload");
  await block.getByLabel("RPE mínimo").fill("abc");
  await block.getByRole("button", { name: "Guardar bloque" }).click();
  await expect(block.getByRole("alert")).toHaveText("Revisa los campos marcados.");
  await expect(block.getByLabel("Regla de progresión")).toHaveValue("deload");
  await block.getByLabel("RPE mínimo").fill("6");
  await block.getByRole("button", { name: "Guardar bloque" }).click();
  await expect(block.getByRole("status")).toHaveText("Guardado.");
  await page.reload();
  await expect(page.getByRole("form", { name: "Datos del bloque" }).getByLabel("Regla de progresión")).toHaveValue("deload");
});

test("a program with enrollments cannot be deleted, and without them it can", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("inscrito").split("@")[0]!.toLowerCase();
  await createProgram(page, "Programa con alumnas", slug);
  const student = uniqueEmail("cms-alumna");
  await createUserWithPassword(student, PASSWORD);
  runSqlForEmail(
    `insert into public.enrollments (user_id, program_id, status, starts_on, source)
     select u.id, p.id, 'active', (now() at time zone 'America/Mexico_City')::date, 'manual'
       from auth.users u, public.programs p
      where u.email = :'email' and p.slug = '${slug}';`,
    student,
  );

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar programa" }).click();
  await expect(page.getByText("No se puede borrar: hay alumnas inscritas en este programa.")).toBeVisible();

  runSqlForEmail(`delete from public.enrollments where user_id = (select id from auth.users where email = :'email');`, student);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar programa" }).click();
  await expect(page).toHaveURL("/admin/programas");
  await expect(page.getByRole("link", { name: "Programa con alumnas" })).toHaveCount(0);
});

test("a student never receives the CMS", async ({ page }) => {
  const email = uniqueEmail("cms-alumna");
  await createUserWithPassword(email, PASSWORD);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await page.goto("/admin/programas");
  await expect(page).toHaveURL("/app");
  const body = await (await page.request.get("/admin/programas", { maxRedirects: 0 })).text();
  expect(body).not.toContain("Nuevo programa");

  await page.goto("/admin/ejercicios");
  await expect(page).toHaveURL("/app");
  const exercises = await (await page.request.get("/admin/ejercicios", { maxRedirects: 0 })).text();
  expect(exercises).not.toContain("Nuevo ejercicio");

  await page.goto("/admin/biblioteca");
  await expect(page).toHaveURL("/app");
  const library = await (await page.request.get("/admin/biblioteca", { maxRedirects: 0 })).text();
  expect(library).not.toContain("Nuevo video");

  const ids = "00000000-0000-4000-8000-000000000001";
  await page.goto(`/admin/programas/${ids}/rutinas/${ids}/dias/${ids}`);
  await expect(page).toHaveURL("/app");
});

test("a coach builds a routine: days, block weeks and the limits of its length", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("rutinas").split("@")[0]!.toLowerCase();
  await createProgram(page, "Programa con rutinas", slug);
  await createBlock(page, "Base");
  await createBlock(page, "Carga");

  const routine = page.getByRole("form", { name: "Nueva rutina" });
  await routine.getByLabel("Título").fill("Gym básico");
  await routine.getByLabel("Entorno").selectOption({ label: "Gimnasio" });
  await routine.getByLabel("Nivel").selectOption({ label: "Básico" });
  await routine.getByLabel("Duración en semanas").fill("8");
  await routine.getByRole("button", { name: "Crear rutina" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gym básico" })).toBeVisible();

  // Days live inside the routine's weeks.
  const day = page.getByRole("form", { name: "Nuevo día" });
  await day.getByLabel("Título del día").fill("Tren inferior");
  await day.getByLabel("Día (1-5)").fill("1");
  await day.getByLabel("Hasta la semana").fill("9");
  await day.getByRole("button", { name: "Crear día" }).click();
  await expect(day.getByText("Debe estar dentro de la rutina y no antes de la semana inicial.")).toBeVisible();
  await day.getByLabel("Hasta la semana").fill("4");
  await day.getByRole("button", { name: "Crear día" }).click();
  await expect(page.getByRole("form", { name: "Día 1, semanas 1 a 4" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Nuevo día" }).getByLabel("Título del día")).toHaveValue("");

  // Each block uses 4 routine weeks, all inside the routine, once per routine.
  const assign = () => page.getByRole("form", { name: "Asignar bloque" });
  await assign().getByLabel("Bloque", { exact: true }).selectOption({ label: "Bloque 1: Base" });
  await assign().getByRole("button", { name: "Asignar bloque" }).click();
  await expect(page.getByRole("list", { name: "Bloques que usan la rutina" })).toContainText("Bloque 1: Base → semanas 1 a 4");
  await assign().getByLabel("Bloque", { exact: true }).selectOption({ label: "Bloque 2: Carga" });
  await assign().getByLabel("Desde la semana").fill("abc");
  await assign().getByRole("button", { name: "Asignar bloque" }).click();
  await expect(assign().getByText("Usa un número entero.")).toBeVisible();
  await assign().getByLabel("Desde la semana").fill("6");
  await assign().getByRole("button", { name: "Asignar bloque" }).click();
  await expect(assign().getByText("Las semanas del bloque deben caber en la rutina.")).toBeVisible();
  await assign().getByLabel("Desde la semana").fill("5");
  await assign().getByRole("button", { name: "Asignar bloque" }).click();
  await expect(page.getByRole("list", { name: "Bloques que usan la rutina" })).toContainText("Bloque 2: Carga → semanas 5 a 8");
  await assign().getByLabel("Bloque", { exact: true }).selectOption({ label: "Bloque 1: Base" });
  await assign().getByRole("button", { name: "Asignar bloque" }).click();
  await expect(assign().getByText("Ese bloque ya usa esta rutina.").first()).toBeVisible();

  // The routine cannot become shorter than the weeks its blocks use.
  const data = page.getByRole("form", { name: "Datos de la rutina" });
  await data.getByLabel("Duración en semanas").fill("4");
  await data.getByRole("button", { name: "Guardar rutina" }).click();
  await expect(data.getByText("Debe ser al menos 1 y cubrir las semanas que ya usan sus días y bloques.")).toBeVisible();
  await expect(data.getByLabel("Entorno")).toHaveValue("gym");

  // Remove a mapping and a day, then the routine.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("list", { name: "Bloques que usan la rutina" }).getByRole("listitem").filter({ hasText: "Carga" }).getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByRole("list", { name: "Bloques que usan la rutina" }).getByRole("listitem")).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("form", { name: "Día 1, semanas 1 a 4" }).getByRole("button", { name: "Borrar día" }).click();
  await expect(page.getByText("Esta rutina todavía no tiene días.")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar rutina" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Programa con rutinas" })).toBeVisible();
  await expect(page.getByText("Este programa todavía no tiene rutinas.")).toBeVisible();
});

test("a coach keeps the exercise catalog: lists, edits, and deletes only exercises no routine uses", async ({ page }) => {
  await signInAsCoach(page);
  const name = `Sentadilla goblet ${uniqueEmail("e").split("@")[0]}`;
  await page.goto("/admin");
  await page.getByRole("link", { name: "Ejercicios" }).click();
  await expect(page).toHaveURL("/admin/ejercicios");

  const form = page.getByRole("form", { name: "Nuevo ejercicio" });
  // Blanks pass the browser's required check; the server trims them and refuses the name.
  await form.getByLabel("Nombre").fill("   ");
  await form.getByRole("button", { name: "Crear ejercicio" }).click();
  await expect(form.getByText("Este campo es obligatorio.")).toBeVisible();

  await form.getByLabel("Nombre").fill(name);
  await form.getByLabel("Grupos musculares").fill(" cuádriceps, glúteos,, Glúteos ");
  await form.getByLabel("Equipo").fill("mancuerna");
  await form.getByRole("textbox", { name: "Indicaciones" }).fill("Pecho **arriba**");
  await form.getByRole("button", { name: "Crear ejercicio" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const data = page.getByRole("form", { name: "Datos del ejercicio" });
  await expect(data.getByLabel("Grupos musculares")).toHaveValue("cuádriceps, glúteos");
  await expect(data.getByRole("textbox", { name: "Indicaciones" })).toHaveValue("Pecho **arriba**");

  await data.getByLabel("Equipo").fill("mancuerna, banco");
  await data.getByRole("button", { name: "Guardar ejercicio" }).click();
  await expect(data.getByText("Guardado.")).toBeVisible();

  await page.getByRole("link", { name: "← Ejercicios" }).click();
  const item = page.getByRole("list", { name: "Ejercicios" }).getByRole("listitem").filter({ hasText: name });
  await expect(item).toContainText("cuádriceps, glúteos · mancuerna, banco");
  await item.getByRole("link", { name }).click();

  // A routine day uses it: storage restricts the delete.
  runSqlForEmail(
    `with program as (
       insert into public.programs (slug, title, duration_weeks)
       values ('ejercicio-' || substr(md5(:'email'), 1, 12), 'Programa del ejercicio', 4) returning id),
     routine as (
       insert into public.workout_templates (program_id, environment, level, title, cover_weeks)
       select id, 'gym', 'basic', 'Rutina', 4 from program returning id),
     day as (
       insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
       select id, 1, 4, 1, 'Pierna' from routine returning id)
     insert into public.day_exercises (workout_day_id, position, exercise_id)
     select day.id, 1, e.id from day, public.exercises e where e.name = :'email';`,
    name,
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar ejercicio" }).click();
  await expect(page.getByText("No se puede borrar: lo usan días de rutina.")).toBeVisible();

  runSqlForEmail(
    `delete from public.day_exercises where exercise_id = (select id from public.exercises where name = :'email');`,
    name,
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar ejercicio" }).click();
  await expect(page).toHaveURL("/admin/ejercicios");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});

test("a coach links Bunny videos to a routine day and an exercise demo", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("videos").split("@")[0]!.toLowerCase();
  await createProgram(page, "Programa con videos", slug);
  const routine = page.getByRole("form", { name: "Nueva rutina" });
  await routine.getByLabel("Título").fill("Casa básico");
  await routine.getByLabel("Entorno").selectOption({ label: "Casa" });
  await routine.getByLabel("Nivel").selectOption({ label: "Básico" });
  await routine.getByLabel("Duración en semanas").fill("4");
  await routine.getByRole("button", { name: "Crear rutina" }).click();
  const day = page.getByRole("form", { name: "Nuevo día" });
  await day.getByLabel("Título del día").fill("Pierna");
  await day.getByLabel("Día (1-5)").fill("1");
  await day.getByLabel("Hasta la semana").fill("4");
  await day.getByRole("button", { name: "Crear día" }).click();

  // The picker lists the library (Bunny stand-in: e2e/bunny-mock.mjs) and searches it.
  const dayVideo = page.getByRole("region", { name: "Video del día 1, semanas 1 a 4" });
  await expect(dayVideo).toContainText("Sin video");
  const routineUrl = page.url();
  await dayVideo.getByRole("button", { name: "Elegir video" }).click();
  const results = dayVideo.getByRole("list", { name: "Videos de la librería" });
  await expect(results.getByRole("listitem")).toHaveCount(3);
  await expect(results.getByRole("button", { name: "Elegir Core en proceso" })).toBeDisabled();
  await expect(results.getByRole("listitem").filter({ hasText: "Core en proceso" })).toContainText("Procesando");
  await dayVideo.getByLabel("Buscar en la librería").fill("glúteo");
  await dayVideo.getByRole("button", { name: "Buscar" }).click();
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await results.getByRole("button", { name: "Elegir Glúteo activación" }).click();
  await expect(dayVideo).toContainText("Glúteo activación (1:05)");
  await page.reload();
  await expect(dayVideo).toContainText("Glúteo activación (1:05)");

  // The same video as an exercise demo (registered once, linked twice).
  await page.goto("/admin/ejercicios");
  const exercise = page.getByRole("form", { name: "Nuevo ejercicio" });
  const name = `Puente de glúteo ${slug}`;
  await exercise.getByLabel("Nombre").fill(name);
  await exercise.getByRole("button", { name: "Crear ejercicio" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const demo = page.getByRole("region", { name: "Video demostrativo" });
  await demo.getByRole("button", { name: "Elegir video" }).click();
  await demo.getByRole("button", { name: "Elegir Glúteo activación" }).click();
  await expect(demo).toContainText("Glúteo activación (1:05)");
  page.once("dialog", (dialog) => dialog.accept());
  await demo.getByRole("button", { name: "Quitar video" }).click();
  await expect(demo).toContainText("Sin video");

  await page.goto(routineUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await dayVideo.getByRole("button", { name: "Quitar video" }).click();
  await expect(dayVideo).toContainText("Sin video");
});

test("a coach keeps the video library: a video is required, order per category, category and video changes, delete", async ({ page }) => {
  // The library is shared by every run: start without the items made from the Bunny stand-in's
  // videos (e2e/bunny-mock.mjs), so real videos on a local database are left alone.
  runSqlForEmail(
    `delete from public.library_items where video_id in (select id from public.videos
       where provider = 'bunny' and provider_id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'));`,
    "unused@test.local",
  );
  await signInAsCoach(page);
  await page.goto("/admin");
  await page.getByRole("link", { name: "Biblioteca" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Biblioteca" })).toBeVisible();

  const form = page.getByRole("form", { name: "Nuevo video de la biblioteca" });
  await form.getByRole("button", { name: "Agregar a la biblioteca" }).click();
  await expect(form).toContainText("Elige un video de la librería.");
  await expect(form).toContainText("Elige al menos una categoría.");

  async function addVideo(title: string, duration: string, category: string) {
    const picker = form.getByRole("region", { name: "Video" });
    await picker.getByRole("button", { name: /^(Elegir|Cambiar) video$/ }).click();
    await expect(picker.getByRole("button", { name: "Elegir Core en proceso" })).toBeDisabled();
    await picker.getByRole("button", { name: `Elegir ${title}` }).click();
    await expect(picker).toContainText(`${title} (${duration})`);
    await form.getByLabel(category, { exact: true }).check();
    await form.getByRole("button", { name: "Agregar a la biblioteca" }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }

  await addVideo("Pierna día 1", "5:30", "Movilidad articular");
  const details = page.getByRole("form", { name: "Datos del video" });
  await details.getByLabel("Nivel").selectOption({ label: "Básico" });
  await details.getByLabel("Zonas del cuerpo").fill("cadera, Columna,, columna");
  await details.getByRole("button", { name: "Guardar" }).click();
  await expect(details).toContainText("Guardado.");
  await page.reload();
  await expect(details.getByLabel("Zonas del cuerpo")).toHaveValue("cadera, Columna");
  await expect(details.getByLabel("Nivel")).toHaveValue("basic");
  await page.getByRole("link", { name: "← Biblioteca" }).click();
  await addVideo("Glúteo activación", "1:05", "Movilidad articular");
  await page.getByRole("link", { name: "← Biblioteca" }).click();

  // New items go last in their category; the arrows reorder it and the order is stored.
  // Only this test's videos are checked: a local database may hold seeded or other library videos.
  const OURS = /^(Pierna día 1|Glúteo activación)$/;
  const mobility = page.getByRole("list", { name: "Movilidad articular", exact: true }).getByRole("link").filter({ hasText: OURS });
  await expect(mobility).toHaveText(["Pierna día 1", "Glúteo activación"]);
  await page.getByRole("button", { name: "Subir Glúteo activación" }).click();
  await expect(mobility).toHaveText(["Glúteo activación", "Pierna día 1"]);
  await page.reload();
  await expect(mobility).toHaveText(["Glúteo activación", "Pierna día 1"]);

  // Moving an item to another category takes it out of this list.
  await mobility.filter({ hasText: "Glúteo activación" }).click();
  const categories = page.getByRole("form", { name: "Datos del video" }).getByRole("group", { name: "Categorías" });
  await categories.getByLabel("Movilidad articular", { exact: true }).uncheck();
  await categories.getByLabel("Terapéuticos", { exact: true }).check();
  await page.getByRole("form", { name: "Datos del video" }).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("form", { name: "Datos del video" })).toContainText("Guardado.");
  await page.getByRole("link", { name: "← Biblioteca" }).click();
  await expect(mobility).toHaveText(["Pierna día 1"]);
  await expect(page.getByRole("list", { name: "Terapéuticos", exact: true }).getByRole("link").filter({ hasText: OURS })).toHaveText(["Glúteo activación"]);

  // The video can be changed, never removed.
  await mobility.click();
  const video = page.getByRole("region", { name: "Video" });
  await expect(video.getByRole("button", { name: "Quitar video" })).toHaveCount(0);
  await video.getByRole("button", { name: "Cambiar video" }).click();
  await video.getByRole("button", { name: "Elegir Glúteo activación" }).click();
  await expect(video).toContainText("Video guardado.");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Glúteo activación" })).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Quitar de la biblioteca" }).click();
  await expect(page).toHaveURL("/admin/biblioteca");
  // Only this test's items are checked: a local database may hold other library videos.
  await expect(page.getByRole("heading", { level: 1, name: "Biblioteca" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Movilidad articular", exact: true }).getByRole("link", { name: "Glúteo activación" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Terapéuticos", exact: true }).getByRole("link", { name: "Glúteo activación" })).toHaveCount(1);
});

test("a coach manages the library categories: create, rename, refuse deleting one with content, exercises in a category, delete", async ({ page }) => {
  // The Bunny stand-in's videos start unused, so the library item made here is the only one.
  runSqlForEmail(
    `delete from public.library_items where video_id in (select id from public.videos
       where provider = 'bunny' and provider_id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'));`,
    "unused@test.local",
  );
  await signInAsCoach(page);
  const suffix = uniqueEmail("cat").split("@")[0]!.toLowerCase();
  const first = `Fuerza ${suffix}`;
  const renamed = `Potencia ${suffix}`;
  const second = `Respiración ${suffix}`;
  await page.goto("/admin/biblioteca");

  async function createCategory(name: string) {
    const form = page.getByRole("form", { name: "Nueva categoría" });
    await form.getByLabel("Nombre de la nueva categoría").fill(name);
    await form.getByRole("button", { name: "Crear categoría" }).click();
    await expect(form).toContainText("Categoría creada.");
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }

  // A new category goes last; its name is unique ignoring case.
  await createCategory(first);
  const list = page.getByRole("list", { name: "Categorías de la biblioteca" });
  await expect(list.getByRole("listitem").last().getByRole("textbox")).toHaveValue(first);
  const duplicate = page.getByRole("form", { name: "Nueva categoría" });
  await duplicate.getByLabel("Nombre de la nueva categoría").fill(first.toUpperCase());
  await duplicate.getByRole("button", { name: "Crear categoría" }).click();
  await expect(duplicate).toContainText("Ya existe una categoría con ese nombre.");

  // Rename.
  const row = page.getByRole("form", { name: `Categoría ${first}`, exact: true });
  await row.getByLabel(`Nombre de ${first}`).fill(renamed);
  await row.getByRole("button", { name: `Renombrar ${first}` }).click();
  await expect(page.getByText("Guardado.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: renamed, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: first, exact: true })).toHaveCount(0);

  // A second category, ordered with the arrows: it goes above the first.
  await createCategory(second);
  // Other tests create categories in parallel and one may land between these two, so move it up
  // one step at a time until it is above the first.
  const order = () => list.getByRole("textbox").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  const up = page.getByRole("button", { name: `Subir categoría ${second}` });
  for (let names = await order(); names.indexOf(second) > names.indexOf(renamed); names = await order()) {
    const at = names.indexOf(second);
    await expect(up).toBeEnabled();
    await up.click();
    await expect.poll(async () => (await order()).indexOf(second)).toBeLessThan(at);
  }
  await page.reload();
  const sections = page.getByRole("heading", { level: 2 }).filter({ hasText: new RegExp(`${suffix}$`) });
  await expect(sections).toHaveText([second, renamed]);

  // A category with a video cannot be deleted.
  const form = page.getByRole("form", { name: "Nuevo video de la biblioteca" });
  const picker = form.getByRole("region", { name: "Video" });
  await picker.getByRole("button", { name: /^(Elegir|Cambiar) video$/ }).click();
  await picker.getByRole("button", { name: "Elegir Pierna día 1" }).click();
  await expect(picker).toContainText("Pierna día 1 (5:30)");
  await form.getByLabel(renamed, { exact: true }).check();
  await form.getByLabel(second, { exact: true }).check();
  await form.getByRole("button", { name: "Agregar a la biblioteca" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna día 1" })).toBeVisible();
  await page.goto("/admin/biblioteca");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Borrar categoría ${renamed}` }).click();
  await expect(page.getByText("No puedes borrar una categoría que todavía tiene videos o ejercicios: quítalos primero.")).toBeVisible();
  await expect(page.getByRole("list", { name: renamed, exact: true }).getByRole("link", { name: "Pierna día 1" })).toBeVisible();
  await expect(page.getByRole("list", { name: second, exact: true }).getByRole("link", { name: "Pierna día 1" })).toBeVisible();

  // A catalog exercise with a demo video shows in a category, after its videos.
  const exerciseName = `Sentadilla ${suffix}`;
  await page.goto("/admin/ejercicios");
  const create = page.getByRole("form", { name: "Nuevo ejercicio" });
  await create.getByLabel("Nombre").fill(exerciseName);
  await create.getByRole("group", { name: "Mostrar en la biblioteca" }).getByLabel(second, { exact: true }).check();
  await create.getByRole("button", { name: "Crear ejercicio" }).click();
  await expect(page.getByRole("heading", { level: 1, name: exerciseName })).toBeVisible();
  const links = page.getByRole("form", { name: "Datos del ejercicio" }).getByRole("group", { name: "Mostrar en la biblioteca" });
  await expect(links.getByLabel(second, { exact: true })).toBeChecked();
  await expect(links).toContainText("Solo se muestra si el ejercicio tiene video demo.");
  await page.goto("/admin/biblioteca");
  const exercises = page.getByRole("list", { name: `Ejercicios en ${second}`, exact: true });
  await expect(exercises).toContainText(exerciseName);
  await expect(exercises).toContainText("Sin video demo: no se muestra");

  await page.goto("/admin/ejercicios");
  await page.getByRole("link", { name: exerciseName }).click();
  const demo = page.getByRole("region", { name: "Video demostrativo" });
  await demo.getByRole("button", { name: "Elegir video" }).click();
  await demo.getByRole("button", { name: "Elegir Pierna día 1" }).click();
  await expect(demo).toContainText("Pierna día 1 (5:30)");
  await page.goto("/admin/biblioteca");
  await expect(page.getByRole("list", { name: `Ejercicios en ${second}`, exact: true })).not.toContainText("Sin video demo: no se muestra");
  await expect(page.getByRole("list", { name: `Ejercicios en ${second}`, exact: true }).getByRole("link", { name: exerciseName })).toBeVisible();

  // An exercise keeps a category from being deleted too; once both are gone it can be deleted.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Borrar categoría ${second}` }).click();
  await expect(page.getByText("No puedes borrar una categoría que todavía tiene videos o ejercicios: quítalos primero.").last()).toBeVisible();
  await page.goto("/admin/ejercicios");
  await page.getByRole("link", { name: exerciseName }).click();
  const unlink = page.getByRole("form", { name: "Datos del ejercicio" });
  await unlink.getByLabel(second, { exact: true }).uncheck();
  await unlink.getByRole("button", { name: "Guardar ejercicio" }).click();
  await expect(unlink).toContainText("Guardado.");
  await page.goto("/admin/biblioteca");
  await page.getByRole("link", { name: "Pierna día 1" }).first().click();
  const item = page.getByRole("form", { name: "Datos del video" });
  await item.getByLabel(second, { exact: true }).uncheck();
  await item.getByRole("button", { name: "Guardar" }).click();
  await expect(item).toContainText("Guardado.");
  await page.goto("/admin/biblioteca");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Borrar categoría ${second}` }).click();
  await expect(page.getByRole("heading", { level: 2, name: second, exact: true })).toHaveCount(0);
});

test("a coach builds a routine day: catalog exercises, sets notation, intensity, reorder, edit and remove", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("dia").split("@")[0]!.toLowerCase();
  const squat = `Sentadilla ${slug}`;
  const row = `Remo ${slug}`;
  for (const name of [squat, row]) {
    await page.goto("/admin/ejercicios");
    const exercise = page.getByRole("form", { name: "Nuevo ejercicio" });
    await exercise.getByLabel("Nombre").fill(name);
    await exercise.getByRole("button", { name: "Crear ejercicio" }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  await createProgram(page, "Programa con ejercicios", slug);
  const routine = page.getByRole("form", { name: "Nueva rutina" });
  await routine.getByLabel("Título").fill("Gimnasio básico");
  await routine.getByLabel("Entorno").selectOption({ label: "Gimnasio" });
  await routine.getByLabel("Nivel").selectOption({ label: "Básico" });
  await routine.getByLabel("Duración en semanas").fill("4");
  await routine.getByRole("button", { name: "Crear rutina" }).click();
  const day = page.getByRole("form", { name: "Nuevo día" });
  await day.getByLabel("Título del día").fill("Pierna");
  await day.getByLabel("Día (1-5)").fill("1");
  await day.getByLabel("Hasta la semana").fill("4");
  await day.getByRole("button", { name: "Crear día" }).click();
  await page.getByRole("link", { name: "Ejercicios del día 1, semanas 1 a 4" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pierna" })).toBeVisible();
  const dayUrl = page.url();
  await expect(page.getByText("Este día todavía no tiene ejercicios.")).toBeVisible();

  // Field problems come back together and keep what the coach typed.
  const form = page.getByRole("form", { name: "Nuevo ejercicio del día" });
  await form.getByLabel("Series").fill("quince");
  await form.getByLabel("Valor de intensidad").fill("7");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  await expect(form).toContainText("Revisa los campos marcados.");
  await expect(form).toContainText("Escribe objetivo×series separadas con +");
  await expect(form.getByLabel("Series")).toHaveValue("quince");

  await form.getByLabel("Ejercicio").selectOption({ label: squat });
  await form.getByLabel("Series").fill("15x1 @50% + 10×3");
  await form.getByLabel("Descanso (segundos)").fill("90");
  await form.getByLabel("Intensidad", { exact: true }).selectOption({ label: "RIR" });
  await form.getByLabel("Valor de intensidad").fill("2");
  await form.getByLabel("Objetivo").selectOption({ label: "Fuerza" });
  await form.getByLabel("Pedir video para revisión de técnica").check();
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  const list = page.getByRole("list", { name: "Ejercicios del día" });
  await expect(list.getByRole("listitem").first()).toContainText(`1. ${squat} (Fuerza)`);
  await expect(list.getByRole("listitem").first()).toContainText("15×1 @50% + 10×3 · RIR 2 · descanso 1:30");

  await form.getByLabel("Ejercicio").selectOption({ label: row });
  await form.getByLabel("Series").fill("12×3");
  await form.getByLabel("Superserie").fill("A");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByRole("listitem").nth(1)).toContainText(`2. ${row}`);

  // The arrows reorder the day and the order is stored.
  await page.getByRole("button", { name: `Subir ${row}` }).click();
  await expect(list.getByRole("listitem").first()).toContainText(`1. ${row}`);
  await page.reload();
  await expect(list.getByRole("listitem").first()).toContainText(`1. ${row}`);
  await expect(list.getByRole("listitem").nth(1)).toContainText(`2. ${squat}`);

  // Each row opens its own form with the stored values.
  await page.getByText(`Editar ${squat}`).click();
  const edit = page.getByRole("form", { name: `Datos de 2. ${squat}` });
  await expect(edit.getByLabel("Series")).toHaveValue("15×1 @50% + 10×3");
  await expect(edit.getByLabel("Pedir video para revisión de técnica")).toBeChecked();
  await edit.getByLabel("Descanso (segundos)").fill("120");
  await edit.getByRole("button", { name: "Guardar ejercicio" }).click();
  await expect(edit).toContainText("Guardado.");
  await expect(list.getByRole("listitem").nth(1)).toContainText("descanso 2:00");

  // A catalog exercise a day uses cannot be deleted.
  await page.goto("/admin/ejercicios");
  await page.getByRole("link", { name: row }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Borrar ejercicio" }).click();
  await expect(page.getByText("No se puede borrar: lo usan días de rutina.")).toBeVisible();

  await page.goto(dayUrl);
  await page.getByText(`Editar ${row}`).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Quitar del día" }).first().click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("listitem").first()).toContainText(`1. ${squat}`);
});

test("a coach writes a routine in the standard format: ranges, max reps, time, alternatives, progression and the RPE warning", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("estandar").split("@")[0]!.toLowerCase();
  const barbell = `Press militar con barra ${slug}`;
  const machine = `Press militar en máquina ${slug}`;
  for (const name of [barbell, machine]) {
    await page.goto("/admin/ejercicios");
    const exercise = page.getByRole("form", { name: "Nuevo ejercicio" });
    await exercise.getByLabel("Nombre").fill(name);
    await exercise.getByRole("button", { name: "Crear ejercicio" }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  // Block 1 is the month's reference: RPE 6 to 7.
  await createProgram(page, "Programa estándar", slug);
  await createBlock(page, "Base");
  await blockTitles(page).filter({ hasText: "Base" }).click();
  const block = page.getByRole("form", { name: "Datos del bloque" });
  await block.getByLabel("RPE mínimo").fill("6");
  await block.getByLabel("RPE máximo").fill("7");
  await block.getByRole("button", { name: "Guardar bloque" }).click();
  await expect(block.getByRole("status")).toHaveText("Guardado.");
  await page.getByRole("link", { name: /^←/ }).click();

  // The routine keeps its progression text.
  const routine = page.getByRole("form", { name: "Nueva rutina" });
  await routine.getByLabel("Título").fill("Gym estándar");
  await routine.getByLabel("Entorno").selectOption({ label: "Gimnasio" });
  await routine.getByLabel("Nivel").selectOption({ label: "Básico" });
  await routine.getByLabel("Duración en semanas").fill("8");
  await routine.getByRole("textbox", { name: "Progresión", exact: true }).fill("Semanas 1-2: técnica, cargas moderadas (RPE 7-8).");
  await routine.getByRole("button", { name: "Crear rutina" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gym estándar" })).toBeVisible();
  const data = page.getByRole("form", { name: "Datos de la rutina" });
  await expect(data.getByRole("textbox", { name: "Progresión", exact: true })).toHaveValue("Semanas 1-2: técnica, cargas moderadas (RPE 7-8).");
  // Saving the routine again keeps the text.
  await data.getByLabel("Título").fill("Gym estándar A");
  await data.getByRole("button", { name: "Guardar rutina" }).click();
  await expect(data.getByRole("status")).toHaveText("Guardado.");
  await page.reload();
  await expect(page.getByRole("form", { name: "Datos de la rutina" }).getByRole("textbox", { name: "Progresión", exact: true })).toHaveValue(
    "Semanas 1-2: técnica, cargas moderadas (RPE 7-8).",
  );

  const assign = page.getByRole("form", { name: "Asignar bloque" });
  await assign.getByLabel("Bloque", { exact: true }).selectOption({ label: "Bloque 1: Base" });
  await assign.getByRole("button", { name: "Asignar bloque" }).click();
  await expect(page.getByRole("list", { name: "Bloques que usan la rutina" })).toContainText("Bloque 1: Base → semanas 1 a 4");
  const day = page.getByRole("form", { name: "Nuevo día" });
  await day.getByLabel("Título del día").fill("Tren superior");
  await day.getByLabel("Día (1-5)").fill("2");
  await day.getByLabel("Hasta la semana").fill("2");
  await day.getByRole("button", { name: "Crear día" }).click();
  await page.getByRole("link", { name: "Ejercicios del día 2, semanas 1 a 2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tren superior" })).toBeVisible();

  // Ranges must end above their start, and an exercise is not its own alternative.
  const form = page.getByRole("form", { name: "Nuevo ejercicio del día" });
  await form.getByLabel("Ejercicio").selectOption({ label: barbell });
  await form.getByLabel("Alternativa").selectOption({ label: barbell });
  await form.getByLabel("Series").fill("15-10×3");
  await form.getByLabel("Descanso (segundos)").fill("120");
  await form.getByLabel("Descanso máximo (segundos)").fill("60");
  await form.getByLabel("Intensidad", { exact: true }).selectOption({ label: "RPE" });
  await form.getByLabel("Valor de intensidad").fill("9");
  await form.getByLabel("Valor máximo de intensidad").fill("9");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  await expect(form).toContainText("Revisa los campos marcados.");
  await expect(form).toContainText("Elige otro ejercicio de la lista, distinto del principal.");
  await expect(form).toContainText("un rango termina arriba de su inicio");
  await expect(form).toContainText("Debe ser mayor que el descanso y no pasar de 3600 segundos.");
  await expect(form).toContainText("Debe ser mayor que el valor de intensidad y estar dentro de su escala.");

  // RPE 9 to 10 is outside block 1 (6 to 7): a warning, and the exercise is saved.
  await form.getByLabel("Alternativa").selectOption({ label: machine });
  await form.getByLabel("Series").fill("10-15×4 + máx×1");
  await form.getByLabel("Descanso máximo (segundos)").fill("300");
  await form.getByLabel("Valor máximo de intensidad").fill("10");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  const list = page.getByRole("list", { name: "Ejercicios del día" });
  const first = list.getByRole("listitem").first();
  await expect(first).toContainText(`1. ${barbell}`);
  await expect(first).toContainText(`10-15×4 + máx×1 · RPE 9 a 10 · descanso 2:00 a 5:00 · o ${machine}`);
  await expect(first.getByRole("note")).toHaveText("El RPE está fuera del rango del bloque (bloque 1: 6 a 7).");

  // Timed sets and a duration; RPE inside the block's range warns nothing.
  await form.getByLabel("Ejercicio").selectOption({ label: machine });
  await form.getByLabel("Series").fill("20s + 30s + 40s + 20min @escaladora");
  await form.getByLabel("Intensidad", { exact: true }).selectOption({ label: "RPE" });
  await form.getByLabel("Valor de intensidad").fill("6.5");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  const second = list.getByRole("listitem").nth(1);
  await expect(second).toContainText("20s×1 + 30s×1 + 40s×1 + 20min×1 @escaladora · RPE 6.5");
  await expect(second.getByRole("note")).toHaveCount(0);

  // Two scales on one exercise, as the guide writes "RIR 2 / RPE 6-7".
  await form.getByLabel("Ejercicio").selectOption({ label: barbell });
  await form.getByLabel("Series").fill("8-10×3");
  await form.getByLabel("Lado", { exact: true }).selectOption({ label: "Por pierna" });
  await form.getByLabel("Intensidad", { exact: true }).selectOption({ label: "RIR" });
  await form.getByLabel("Valor de intensidad").fill("2");
  await form.getByLabel("Segunda intensidad", { exact: true }).selectOption({ label: "RIR" });
  await form.getByLabel("Valor de la segunda intensidad").fill("3");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  await expect(form.getByText("Elige una escala distinta de la primera intensidad.")).toBeVisible();
  await form.getByLabel("Segunda intensidad", { exact: true }).selectOption({ label: "RPE" });
  await form.getByLabel("Valor de la segunda intensidad").fill("6");
  await form.getByLabel("Valor máximo de la segunda intensidad").fill("7");
  await form.getByRole("button", { name: "Agregar ejercicio" }).click();
  const third = list.getByRole("listitem").nth(2);
  await expect(third).toContainText("8-10×3 por pierna · RIR 2 / RPE 6 a 7");
  await expect(third.getByRole("note")).toHaveCount(0);

  // The row's form reads back the stored values.
  await page.reload();
  await page.getByText(`Editar ${barbell}`).first().click();
  const edit = page.getByRole("form", { name: `Datos de 1. ${barbell}` });
  await expect(edit.getByLabel("Series")).toHaveValue("10-15×4 + máx×1");
  await expect(edit.getByLabel("Alternativa")).toHaveValue(/.+/);
  await expect(edit.getByLabel("Alternativa").locator("option:checked")).toHaveText(machine);
  await expect(edit.getByLabel("Descanso máximo (segundos)")).toHaveValue("300");
  await expect(edit.getByLabel("Valor máximo de intensidad")).toHaveValue("10");
  await page.getByText(`Editar ${barbell}`).nth(1).click();
  const editThird = page.getByRole("form", { name: `Datos de 3. ${barbell}` });
  await expect(editThird.getByLabel("Segunda intensidad", { exact: true }).locator("option:checked")).toHaveText("RPE");
  await expect(editThird.getByLabel("Valor máximo de la segunda intensidad")).toHaveValue("7");
  await expect(editThird.getByLabel("Lado", { exact: true }).locator("option:checked")).toHaveText("Por pierna");
});

test("a coach sets how the program is sold: months per period, offers, and the period of each routine", async ({ page }) => {
  await signInAsCoach(page);
  const slug = uniqueEmail("venta").split("@")[0]!.toLowerCase();
  await createProgram(page, "Programa a la venta", slug);
  // Periods are counted from the program's real blocks: 6 blocks are 3 periods of 2 months.
  for (const title of ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"]) await createBlock(page, title);
  const sale = page.getByRole("region", { name: "Venta" });
  await expect(sale).toContainText("2 bloques por periodo: 3 periodos en el programa.");
  await expect(sale).toContainText("Este programa todavía no tiene ofertas.");

  // Field problems come back together; a second offer of the same size is refused.
  const offer = sale.getByRole("form", { name: "Nueva oferta" });
  await offer.getByLabel("Nombre").fill("Bimestre");
  await offer.getByLabel("Periodos que incluye").fill("0");
  await offer.getByLabel("Precio (MXN)").fill("-5");
  await offer.getByLabel("Acceso (meses desde la compra)").fill("6");
  await offer.getByRole("button", { name: "Agregar oferta" }).click();
  await expect(offer).toContainText("Elige menos periodos de los que tiene el programa, o déjalo vacío para todo el programa.");
  await expect(offer).toContainText("Usa un precio en pesos con máximo dos decimales");
  // The whole program is the empty field: an offer of 3 periods (all of them) is refused.
  await offer.getByLabel("Periodos que incluye").fill("3");
  await offer.getByLabel("Precio (MXN)").fill("990");
  await offer.getByRole("button", { name: "Agregar oferta" }).click();
  // Wait for this answer (the price is valid now), then check the periods are still refused.
  await expect(offer).not.toContainText("Usa un precio en pesos");
  await expect(offer).toContainText("Elige menos periodos de los que tiene el programa");
  await offer.getByLabel("Periodos que incluye").fill("1");
  await offer.getByRole("button", { name: "Agregar oferta" }).click();
  const offers = sale.getByRole("list", { name: "Ofertas" }).getByRole("listitem");
  await expect(offers).toHaveCount(1);
  await expect(offers.first()).toContainText("Bimestre: 1 periodo (2 bloques)");
  await expect(offers.first()).toContainText("6 meses de acceso · a la venta");

  const year = sale.getByRole("form", { name: "Nueva oferta" });
  await year.getByLabel("Nombre").fill("Año");
  await year.getByLabel("Precio (MXN)").fill("4490.50");
  await year.getByLabel("Acceso (meses desde la compra)").fill("15");
  await year.getByRole("button", { name: "Agregar oferta" }).click();
  await expect(offers).toHaveCount(2);
  await expect(offers.nth(1)).toContainText("Año: Todo el programa (3 periodos)");

  const again = sale.getByRole("form", { name: "Nueva oferta" });
  await again.getByLabel("Nombre").fill("Otro bimestre");
  await again.getByLabel("Periodos que incluye").fill("1");
  await again.getByLabel("Precio (MXN)").fill("1");
  await again.getByLabel("Acceso (meses desde la compra)").fill("1");
  await again.getByRole("button", { name: "Agregar oferta" }).click();
  await expect(again).toContainText("Ya hay una oferta con esa cantidad de periodos en este programa.");

  // Editing pauses an offer; deleting removes it.
  await page.getByText("Editar Bimestre").click();
  const edit = page.getByRole("form", { name: "Oferta Bimestre" });
  await edit.getByLabel("A la venta").uncheck();
  await edit.getByRole("button", { name: "Guardar oferta" }).click();
  await expect(edit).toContainText("Guardado.");
  await expect(offers.first()).toContainText("pausada");

  // Months per period is saved with the program and kept by later saves.
  const data = page.getByRole("form", { name: "Datos del programa" });
  await data.getByLabel("Bloques por periodo").fill("3");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await page.reload();
  await expect(sale).toContainText("3 bloques por periodo: 2 periodos en el programa.");
  await expect(offers.nth(1)).toContainText("Año: Todo el programa (2 periodos)");
  await data.getByLabel("Título").fill("Programa a la venta 2");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await page.reload();
  await expect(data.getByLabel("Bloques por periodo")).toHaveValue("3");

  // The store description (odd/tasks/e27-strength-launch.md S2): saved, kept by later saves.
  await data.getByLabel("Descripción para la tienda", { exact: true }).fill("Programa de fuerza para la tienda.");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await data.getByLabel("Título").fill("Programa a la venta 3");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await page.reload();
  await expect(data.getByLabel("Descripción para la tienda", { exact: true })).toHaveValue("Programa de fuerza para la tienda.");

  // The pre-sale date (odd/tasks/e27-strength-launch.md S4): saved, kept by later saves, rejected when not a date.
  await data.getByLabel("Acceso a partir del (AAAA-MM-DD)").fill("2027-02-30");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Usa una fecha real con el formato AAAA-MM-DD");
  await data.getByLabel("Acceso a partir del (AAAA-MM-DD)").fill("2027-01-15");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await data.getByLabel("Título").fill("Programa a la venta 4");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await page.reload();
  await expect(data.getByLabel("Acceso a partir del (AAAA-MM-DD)")).toHaveValue("2027-01-15");

  // How the access works (odd/tasks/e27-strength-launch.md S7): months by default, by progress when chosen, kept by later saves.
  await expect(data.getByLabel("Duración del acceso")).toHaveValue("months");
  await data.getByLabel("Duración del acceso").selectOption({ label: "Por avance: registra hasta terminar lo que compró; después solo consulta" });
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await data.getByLabel("Título").fill("Programa a la venta 5");
  await data.getByRole("button", { name: "Guardar programa" }).click();
  await expect(data).toContainText("Guardado.");
  await page.reload();
  await expect(data.getByLabel("Duración del acceso")).toHaveValue("progress");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByText("Editar Año").click();
  await page.getByRole("button", { name: "Borrar oferta" }).last().click();
  await expect(offers).toHaveCount(1);

  // A routine shows the period its blocks fall in.
  const routine = page.getByRole("form", { name: "Nueva rutina" });
  await routine.getByLabel("Título").fill("Bimestre 2");
  await routine.getByLabel("Entorno").selectOption({ label: "Gimnasio" });
  await routine.getByLabel("Nivel").selectOption({ label: "Básico" });
  await routine.getByLabel("Duración en semanas").fill("8");
  await routine.getByRole("button", { name: "Crear rutina" }).click();
  await expect(page.getByText("Todavía no la usa ningún bloque")).toBeVisible();
  const mapping = page.getByRole("form", { name: "Asignar bloque" });
  await mapping.getByLabel("Bloque").selectOption({ label: "Bloque 4: Cuatro" });
  await mapping.getByLabel("Desde la semana").fill("1");
  await mapping.getByRole("button", { name: /Asignar/ }).click();
  await expect(page.getByText("Periodo 2 (bloques 4).")).toBeVisible();
});
