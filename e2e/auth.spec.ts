import { expect, type Page, test } from "@playwright/test";

// Runs against local Supabase (`supabase start`): needs the secret key to create
// students and Mailpit to read the login email. Skipped when not configured.
const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run auth e2e tests");

function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

async function createStudent(email: string) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  expect(response.status, await response.clone().text()).toBe(200);
}

type MailpitSummary = { ID: string };

async function searchMail(email: string): Promise<MailpitSummary[]> {
  const query = encodeURIComponent(`to:"${email}"`);
  const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`);
  return ((await response.json()).messages ?? []) as MailpitSummary[];
}

async function readLoginEmail(email: string) {
  let messages: MailpitSummary[] = [];
  await expect
    .poll(async () => (messages = await searchMail(email)).length, { timeout: 15_000 })
    .toBeGreaterThan(0);
  const message = await (await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0]!.ID}`)).json();
  const html: string = message.HTML;
  const code = html.match(/>\s*(\d{6})\s*</)?.[1];
  const link = html.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1]?.replaceAll("&amp;", "&");
  expect(code, "6-digit code in the email").toBeDefined();
  expect(link, "confirm link in the email").toBeDefined();
  return { subject: message.Subject as string, code: code!, link: new URL(link!) };
}

async function requestCode(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Enviar código" }).click();
  await expect(page.getByText(/te enviamos un correo con un enlace y un código/)).toBeVisible();
}

test("a signed-out visitor of the app is sent to login", async ({ page }) => {
  await page.goto("/app");

  await expect(page).toHaveURL("/login?next=%2Fapp");
  await expect(page.getByRole("heading", { level: 1, name: "Inicia sesión" })).toBeVisible();
});

test("a student signs in with the 6-digit code and signs out", async ({ page }) => {
  const email = uniqueEmail("codigo");
  await createStudent(email);

  await requestCode(page, email);
  const mail = await readLoginEmail(email);
  expect(mail.subject).toBe("Tu código para entrar a Movimiento Sano");

  await page.getByLabel("Código de 6 dígitos").fill(mail.code);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();

  // Signed in, the login page sends the student back to the app.
  await page.goto("/login");
  await expect(page).toHaveURL("/app");

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/app");
  await expect(page).toHaveURL("/login?next=%2Fapp");
});

test("a student signs in by opening the link in the email", async ({ page, baseURL }) => {
  const email = uniqueEmail("enlace");
  await createStudent(email);

  await requestCode(page, email);
  const { link } = await readLoginEmail(email);
  expect(link.pathname).toBe("/auth/confirm");
  expect(link.searchParams.get("type")).toBe("email");

  // The email uses the Supabase Site URL; open the same path on the server under test.
  await page.goto(new URL(link.pathname + link.search, baseURL).toString());

  await expect(page).toHaveURL("/app");
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();
});

test("login returns to the protected page that was requested", async ({ page }) => {
  const email = uniqueEmail("siguiente");
  await createStudent(email);

  await page.goto("/app?origen=correo");
  await expect(page).toHaveURL("/login?next=%2Fapp%3Forigen%3Dcorreo");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Enviar código" }).click();
  const { code } = await readLoginEmail(email);
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/app?origen=correo");
});

test("an email without an account gets the same answer and no email", async ({ page }) => {
  const email = uniqueEmail("sin-cuenta");

  await requestCode(page, email);

  await expect(page.getByText(email)).toBeVisible();
  // Give Supabase time to send anything it would send, then check nothing arrived.
  await page.waitForTimeout(1_500);
  expect(await searchMail(email)).toEqual([]);
});

test("resending right away looks the same with or without an account", async ({ browser }) => {
  const known = uniqueEmail("reenvio-con-cuenta");
  await createStudent(known);
  const unknown = uniqueEmail("reenvio-sin-cuenta");

  const statusAfterResend = async (email: string) => {
    const page = await browser.newPage();
    await requestCode(page, email);
    await page.getByRole("button", { name: "Reenviar código" }).click();
    const status = page.locator("form").getByRole("status");
    await expect(status).toBeVisible();
    const text = await status.textContent();
    await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
    await page.close();
    return text;
  };

  // The account is throttled by Supabase on the immediate resend; the text must not tell.
  expect(await statusAfterResend(known)).toBe(await statusAfterResend(unknown));
});

test("the public sign-up endpoint cannot create accounts", async () => {
  const email = uniqueEmail("registro-publico");
  const response = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, create_user: true }),
  });

  expect(response.status).toBeGreaterThanOrEqual(400);
});

test("a wrong code shows an error and keeps the student on the code step", async ({ page }) => {
  const email = uniqueEmail("error");
  await createStudent(email);

  await requestCode(page, email);
  const { code } = await readLoginEmail(email);
  const wrong = code === "000000" ? "111111" : "000000";
  await page.getByLabel("Código de 6 dígitos").fill(wrong);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "El código no es válido o ya venció. Revisa el último correo o pide uno nuevo.",
  );
  await expect(page).toHaveURL(/\/login/);
});

test("an invalid email is rejected before sending", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("laura@correo");
  await page.getByRole("button", { name: "Enviar código" }).click();

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Escribe un correo válido, por ejemplo nombre@correo.com.",
  );
});

test("an invalid email link explains how to get a new code", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=no-existe&type=email");

  await expect(page).toHaveURL("/login?error=enlace");
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "El enlace no es válido o ya venció. Pide un código nuevo para entrar.",
  );
});

for (const [label, next] of [
  ["protocol-relative", "%2F%2Fevil.example"],
  ["tab trick", "%2F%09%2Fevil.example"],
  ["backslash", "%2F%5Cevil.example"],
]) {
  test(`the next parameter cannot redirect to another site (${label})`, async ({ page }) => {
    const email = uniqueEmail("redireccion");
    await createStudent(email);

    await page.goto(`/login?next=${next}`);
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByRole("button", { name: "Enviar código" }).click();
    const { code } = await readLoginEmail(email);
    await page.getByLabel("Código de 6 dígitos").fill(code);
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL("/app");
  });
}

test("the email link ignores a next parameter that points to another site", async ({
  page,
  baseURL,
}) => {
  const email = uniqueEmail("enlace-externo");
  await createStudent(email);

  await requestCode(page, email);
  const { link } = await readLoginEmail(email);
  const url = new URL(link.pathname + link.search, baseURL);
  url.searchParams.set("next", "/\t/evil.example");
  await page.goto(url.toString());

  await expect(page).toHaveURL("/app");
});

test("the service worker never caches private pages", async ({ page }) => {
  const email = uniqueEmail("cache");
  await createStudent(email);

  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await requestCode(page, email);
  const { code } = await readLoginEmail(email);
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();

  const cachedPaths = await page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        paths.push(new URL(request.url).pathname);
      }
    }
    return paths;
  });
  expect(cachedPaths.filter((path) => /^\/(app|login|auth)(\/|$)/.test(path))).toEqual([]);
  // Sanity check: public pages are still cached for offline use.
  expect(cachedPaths).toContain("/");
});
