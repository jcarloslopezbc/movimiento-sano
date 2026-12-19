import { expect, type Page, test } from "@playwright/test";

import {
  createStudent,
  createUserWithPassword,
  runSqlForEmail,
  SECRET_KEY,
  signInWithPassword,
  SUPABASE_URL,
  uniqueEmail,
} from "./support";

// Runs against local Supabase (`supabase start`): needs the secret key to create
// students and Mailpit to read the login email. Skipped when not configured.
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run auth e2e tests");

// The password form lives in a collapsed section of the account screen ("Seguridad y contraseña").
async function openPasswordSection(page: Page) {
  const section = page.locator("details").filter({ hasText: "Crear o cambiar contraseña" });
  if (!(await section.evaluate((el) => (el as HTMLDetailsElement).open))) {
    await section.locator("summary").click();
  }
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
  // Any program or the membership signs in here, so the copy names none in particular.
  await expect(page.getByText("Tu entrenamiento", { exact: true })).toBeVisible();
  await expect(page.getByText("Usa el correo con el que compraste tu programa o membresía. Te enviaremos un enlace y un código para entrar, sin contraseña.")).toBeVisible();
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
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Cuenta" }).click();
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();

  // Signed in, the login page sends the student back to the app.
  await page.goto("/login");
  await expect(page).toHaveURL("/app");

  await page.goto("/app/cuenta");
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
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Cuenta" }).click();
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

test("asking for a code takes at least 500 ms, with or without an account", async ({
  browser,
}) => {
  // A fixed minimum hides the time Supabase spends only on existing accounts.
  const withAccount = uniqueEmail("tiempo-codigo-cuenta");
  await createStudent(withAccount);

  const timeToSend = async (email: string) => {
    const page = await browser.newPage();
    await page.goto("/login");
    await page.getByLabel("Correo electrónico").fill(email);
    const started = Date.now();
    await page.getByRole("button", { name: "Enviar código" }).click();
    await expect(page.getByText(/te enviamos un correo con un enlace y un código/)).toBeVisible();
    const sendMs = Date.now() - started;
    // Resend goes through the same action and must keep the same floor.
    const resendStarted = Date.now();
    await page.getByRole("button", { name: "Reenviar código" }).click();
    await expect(page.getByText(/te enviamos un código nuevo/)).toBeVisible();
    const resendMs = Date.now() - resendStarted;
    await page.close();
    return [sendMs, resendMs];
  };

  for (const ms of [...(await timeToSend(withAccount)), ...(await timeToSend(uniqueEmail("tiempo-codigo")))]) {
    expect(ms).toBeGreaterThanOrEqual(500);
  }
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

  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error_code: "signup_disabled" });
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
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");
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

async function signInWithCode(page: Page, email: string) {
  await requestCode(page, email);
  const { code } = await readLoginEmail(email);
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/app");
}

test("a student creates a password and later signs in with it", async ({ page }) => {
  const email = uniqueEmail("contrasena");
  await createStudent(email);
  await signInWithCode(page, email);

  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Cuenta" }).click();
  await expect(page).toHaveURL("/app/cuenta");
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("mi clave segura 2026");
  await page.getByLabel("Confirmar contraseña").fill("mi clave segura 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Listo. Ya puedes entrar con tu correo y esta contraseña.",
  );

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL("/login");

  await signInWithPassword(page, email, "mi clave segura 2026");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/cuenta");
  await expect(page.getByText(`Entraste como ${email}.`)).toBeVisible();
});

test("password errors look the same for wrong password, no password and no account", async ({
  browser,
}) => {
  const withPassword = uniqueEmail("con-clave");
  const withoutPassword = uniqueEmail("sin-clave");
  await createStudent(withoutPassword);
  // Create the first account with a password through the admin API.
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: withPassword, email_confirm: true, password: "la correcta 123" }),
  });
  expect(response.status).toBe(200);

  const errorFor = async (email: string) => {
    const page = await browser.newPage();
    await signInWithPassword(page, email, "una incorrecta 123");
    const alert = page.locator("form").getByRole("alert");
    await expect(alert).toBeVisible();
    const text = await alert.textContent();
    await page.close();
    return text;
  };

  const expected =
    "Correo o contraseña incorrectos. Si nunca creaste una contraseña, entra con un código.";
  expect(await errorFor(withPassword)).toBe(expected);
  expect(await errorFor(withoutPassword)).toBe(expected);
  expect(await errorFor(uniqueEmail("sin-cuenta-clave"))).toBe(expected);
});

test("a password sign-in answer takes at least 500 ms, with or without an account", async ({
  browser,
}) => {
  const withAccount = uniqueEmail("tiempo-clave-cuenta");
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: withAccount, email_confirm: true, password: "la correcta 123" }),
  });
  expect(created.status).toBe(200);

  const timeToAnswer = async (email: string, password: string, outcome: "error" | "signed-in") => {
    const page = await browser.newPage();
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar con contraseña" }).click();
    await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
    const started = Date.now();
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    if (outcome === "error") await expect(page.locator("form").getByRole("alert")).toBeVisible();
    else await expect(page).toHaveURL("/app");
    const elapsed = Date.now() - started;
    await page.close();
    return elapsed;
  };

  expect(await timeToAnswer(uniqueEmail("tiempo-clave"), "una incorrecta 123", "error")).toBeGreaterThanOrEqual(500);
  expect(await timeToAnswer(withAccount, "una incorrecta 123", "error")).toBeGreaterThanOrEqual(500);
  expect(await timeToAnswer(withAccount, "la correcta 123", "signed-in")).toBeGreaterThanOrEqual(500);
});

test("a short or mismatched new password is rejected", async ({ page }) => {
  const email = uniqueEmail("clave-corta");
  await createStudent(email);
  await signInWithCode(page, email);
  await page.goto("/app/cuenta");

  const form = page.locator("form").filter({ has: page.getByLabel("Nueva contraseña") });
  // Bypass the browser's minlength check to exercise the server rule.
  await form.evaluate((el) => el.setAttribute("novalidate", ""));
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("corta");
  await page.getByLabel("Confirmar contraseña").fill("corta");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(form.getByRole("alert")).toHaveText("Usa al menos 8 caracteres.");

  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("mi clave segura 2026");
  await page.getByLabel("Confirmar contraseña").fill("otra clave segura 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(form.getByRole("alert")).toHaveText("Las contraseñas no coinciden.");
});

test("the account page requires a session", async ({ page }) => {
  await page.goto("/app/cuenta");

  await expect(page).toHaveURL("/login?next=%2Fapp%2Fcuenta");
});

async function refreshTokenOf(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const chunks = cookies
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((cookie) => cookie.value)
    .join("");
  const json = chunks.startsWith("base64-")
    ? Buffer.from(chunks.slice("base64-".length), "base64url").toString("utf8")
    : decodeURIComponent(chunks);
  return JSON.parse(json).refresh_token as string;
}

function renewSession(refreshToken: string) {
  return fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

// Control: proves the page's session can be renewed before the action under test,
// so a later 400 comes from that action. Returns the rotated refresh token.
async function renewableRefreshToken(page: Page): Promise<string> {
  const control = await renewSession(await refreshTokenOf(page));
  expect(control.status).toBe(200);
  return (await control.json()).refresh_token as string;
}

test("signing out ends the session on other devices too", async ({ browser }) => {
  const email = uniqueEmail("dos-dispositivos");
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, email_confirm: true, password: "dos equipos 2026" }),
  });
  expect(created.status).toBe(200);
  const phone = await browser.newPage();
  const laptop = await browser.newPage();
  await signInWithCode(phone, email);
  // A second code right away would hit the per-email resend limit, so use the password.
  await signInWithPassword(laptop, email, "dos equipos 2026");
  await expect(laptop).toHaveURL("/app");
  const laptopRefreshToken = await renewableRefreshToken(laptop);

  await phone.goto("/app/cuenta");
  await phone.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(phone).toHaveURL("/login");

  // The laptop's refresh token was revoked, so its session cannot be renewed.
  const refresh = await renewSession(laptopRefreshToken);
  expect(refresh.status).toBe(400);
  await phone.close();
  await laptop.close();
});

test("changing the password ends the session on other devices", async ({ browser }) => {
  const email = uniqueEmail("cambio-clave-dispositivos");
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, email_confirm: true, password: "clave inicial 2026" }),
  });
  expect(created.status).toBe(200);
  const phone = await browser.newPage();
  const laptop = await browser.newPage();
  await signInWithCode(phone, email);
  await signInWithPassword(laptop, email, "clave inicial 2026");
  await expect(laptop).toHaveURL("/app");
  const laptopRefreshToken = await renewableRefreshToken(laptop);

  await phone.goto("/app/cuenta");
  await openPasswordSection(phone);
  await phone.getByLabel("Nueva contraseña").fill("clave nueva 2026");
  await phone.getByLabel("Confirmar contraseña").fill("clave nueva 2026");
  await phone.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(phone.locator("form").getByRole("status")).toHaveText(
    "Listo. Ya puedes entrar con tu correo y esta contraseña.",
  );

  // The laptop's refresh token was revoked, so its session cannot be renewed.
  const refresh = await renewSession(laptopRefreshToken);
  expect(refresh.status).toBe(400);
  // The device that changed the password stays signed in.
  await phone.goto("/app");
  await expect(phone).toHaveURL("/app");
  await phone.close();
  await laptop.close();
});

test("a signed-out visitor of the admin area is sent to login", async ({ page }) => {
  await page.goto("/admin");

  await expect(page).toHaveURL("/login?next=%2Fadmin");
});

test("a new account is a student and cannot open the admin area", async ({ page }) => {
  const email = uniqueEmail("rol-alumna");
  await createStudent(email);
  await signInWithCode(page, email);

  await page.goto("/admin");

  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Aún no tienes un programa" })).toBeVisible();

  // The staff panel is never sent to a student, not even before the redirect.
  const body = await (await page.request.get("/admin", { maxRedirects: 0 })).text();
  expect(body).not.toContain("/admin/programas");
  expect(body).not.toContain("Panel de coach");
});

test("a coach opens the admin area, and loses it as soon as the role is removed", async ({ page }) => {
  const email = uniqueEmail("rol-coach");
  await createStudent(email);
  runSqlForEmail(
    `update public.profiles set role = 'coach'
      where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await signInWithCode(page, email);

  await page.goto("/admin");
  await expect(page).toHaveURL("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Panel de coach" })).toBeVisible();
  await expect(page.getByText(`Entraste como ${email} (coach).`)).toBeVisible();

  // The role is read from profiles on every request: no new sign-in needed.
  runSqlForEmail(
    `update public.profiles set role = 'student'
      where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await page.goto("/admin");
  await expect(page).toHaveURL("/app");
});

// Makes every session of the student look 25 hours old, so Supabase asks to reauthenticate.
function ageSessions(email: string) {
  runSqlForEmail(
    `update auth.sessions set created_at = now() - interval '25 hours'
      where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
}

async function readVerificationCode(email: string, seen: number) {
  const subject = "Tu código de verificación de Movimiento Sano";
  let found: MailpitSummary[] = [];
  await expect
    .poll(
      async () => {
        const messages = await searchMail(email);
        const details = await Promise.all(
          messages.map(async (m) => (await fetch(`${MAILPIT_URL}/api/v1/message/${m.ID}`)).json()),
        );
        found = details.filter((d) => d.Subject === subject);
        return found.length;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(seen);
  // Mailpit lists the newest message first.
  const html: string = (found[0] as unknown as { HTML: string }).HTML;
  const code = html.match(/>\s*(\d{6})\s*</)?.[1];
  expect(code, "6-digit code in the verification email").toBeDefined();
  return code!;
}

test("after 24 hours, changing the password needs the code sent by email", async ({ page }) => {
  const email = uniqueEmail("reautenticar");
  await createStudent(email);
  await signInWithCode(page, email);
  ageSessions(email);

  await page.goto("/app/cuenta");
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("clave nueva 2026");
  await page.getByLabel("Confirmar contraseña").fill("clave nueva 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Por seguridad, te enviamos un código a tu correo. Escríbelo para guardar tu contraseña.",
  );
  const firstCode = await readVerificationCode(email, 0);

  // A wrong code is rejected and the typed passwords stay in the form.
  await page.getByLabel("Código de verificación").fill(firstCode === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "El código no es correcto o ya venció. Revisa tu correo o pide otro.",
  );
  await expect(page.getByLabel("Nueva contraseña")).toHaveValue("clave nueva 2026");

  // A mismatch at this step keeps the code field.
  await page.getByLabel("Confirmar contraseña").fill("otra distinta 2026");
  await page.getByLabel("Código de verificación").fill(firstCode);
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("Las contraseñas no coinciden.");
  await expect(page.getByLabel("Código de verificación")).toBeVisible();
  await page.getByLabel("Confirmar contraseña").fill("clave nueva 2026");

  // Supabase spaces codes out (1 s locally, 60 s on hosted projects; the refusal is covered
  // by unit tests). Move the last send back so the new code is never refused here.
  runSqlForEmail(
    `update auth.users set reauthentication_sent_at = now() - interval '2 minutes' where email = :'email';`,
    email,
  );
  await page.getByRole("button", { name: "Enviar otro código" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText("Te enviamos un código nuevo.");
  const secondCode = await readVerificationCode(email, 1);
  await page.getByLabel("Código de verificación").fill(secondCode);
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Listo. Ya puedes entrar con tu correo y esta contraseña.",
  );

  const other = await page.context().browser()!.newPage();
  await signInWithPassword(other, email, "clave nueva 2026");
  await expect(other).toHaveURL("/app");
  await other.close();
});

test("a session ended elsewhere asks to sign in again when saving a password", async ({
  page,
}) => {
  const email = uniqueEmail("sesion-borrada");
  await createStudent(email);
  await signInWithCode(page, email);
  await page.goto("/app/cuenta");
  // The access token is still valid, but its session no longer exists in Supabase.
  runSqlForEmail(
    `delete from auth.sessions where user_id = (select id from auth.users where email = :'email');`,
    email,
  );
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("clave nueva 2026");
  await page.getByLabel("Confirmar contraseña").fill("clave nueva 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Tu sesión terminó. Vuelve a entrar para cambiar tu contraseña.",
  );
});

test("a recent session changes the password without a code", async ({ page }) => {
  const email = uniqueEmail("sesion-reciente");
  await createStudent(email);
  await signInWithCode(page, email);
  await page.goto("/app/cuenta");
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("clave nueva 2026");
  await page.getByLabel("Confirmar contraseña").fill("clave nueva 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("status")).toHaveText(
    "Listo. Ya puedes entrar con tu correo y esta contraseña.",
  );
  await expect(page.getByLabel("Código de verificación")).toHaveCount(0);
});

test("changing the password emails the student a notice", async ({ page }) => {
  const email = uniqueEmail("aviso-clave");
  await createStudent(email);
  await signInWithCode(page, email);
  await page.goto("/app/cuenta");
  await openPasswordSection(page);
  await page.getByLabel("Nueva contraseña").fill("mi clave segura 2026");
  await page.getByLabel("Confirmar contraseña").fill("mi clave segura 2026");
  await page.getByRole("button", { name: "Actualizar contraseña" }).click();
  await expect(page.locator("form").getByRole("status")).toBeVisible();

  await expect
    .poll(
      async () => {
        const messages = await searchMail(email);
        const subjects = await Promise.all(
          messages.map(async (m) => {
            const detail = await (await fetch(`${MAILPIT_URL}/api/v1/message/${m.ID}`)).json();
            return detail.Subject as string;
          }),
        );
        return subjects;
      },
      { timeout: 15_000 },
    )
    .toContain("Tu contraseña de Movimiento Sano cambió");
});

test("Supabase itself rejects passwords shorter than 8 characters", async ({ page }) => {
  const email = uniqueEmail("clave-api");
  await createStudent(email);
  await signInWithCode(page, email);
  const cookies = await page.context().cookies();
  const raw = cookies
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((cookie) => cookie.value)
    .join("");
  const session = JSON.parse(
    raw.startsWith("base64-")
      ? Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8")
      : decodeURIComponent(raw),
  );

  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY!,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: "1234567" }),
  });

  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error_code: "weak_password" });
});

test("the password can be shown and hidden again before signing in", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar con contraseña" }).click();
  const password = page.getByLabel("Contraseña", { exact: true });
  await password.fill("mi clave secreta");
  await expect(password).toHaveAttribute("type", "password");
  const reveal = page.getByRole("button", { name: "Mostrar contraseña" });
  await expect(reveal).toHaveAttribute("aria-pressed", "false");
  await reveal.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(reveal).toHaveAttribute("aria-pressed", "true");
  await reveal.click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue("mi clave secreta");
});

test("a student signs in with her password while it is shown", async ({ page }) => {
  const email = uniqueEmail("clave-visible");
  await createUserWithPassword(email, "mi clave visible 2026");
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar con contraseña" }).click();
  // Wait for the password step; filling earlier would type into the replaced email form.
  await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("mi clave visible 2026");
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app/);
});

// Self sign-up (odd/tasks/e12-sign-up.md S1-S3): name and email, then the usual emailed code.
async function signUp(page: Page, name: string, email: string) {
  await page.goto("/");
  await page.getByRole("link", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL("/registro");
  await expect(page.getByRole("heading", { level: 1, name: "Crea tu cuenta" })).toBeVisible();
  await page.getByLabel("Tu nombre").fill(name);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText(/te enviamos un correo con un enlace y un código/)).toBeVisible();
}

function displayName(email: string): string {
  return runSqlForEmail(
    `select coalesce(p.display_name, '<null>') from public.profiles p join auth.users u on u.id = p.user_id where u.email = :'email';`,
    email,
  ).trim();
}

test("a visitor creates her account from the home page and lands in the app with the emailed code", async ({ page }) => {
  const email = uniqueEmail("registro");
  await signUp(page, "  Ana López ", email);

  const { code } = await readLoginEmail(email);
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { level: 1, name: "Aún no tienes un programa" })).toBeVisible();
  expect(displayName(email)).toBe("Ana López");

  // Signed in, the sign-up page sends her back to the app.
  await page.goto("/registro");
  await expect(page).toHaveURL("/app");
});

test("signing up with an email that already has an account looks the same and only sends a login code", async ({ page }) => {
  const email = uniqueEmail("registro-existe");
  await createStudent(email);
  runSqlForEmail(`update public.profiles set display_name = 'Nombre original' where user_id = (select id from auth.users where email = :'email');`, email);

  await signUp(page, "Otra persona", email);
  const { code } = await readLoginEmail(email);
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/app");
  expect(displayName(email)).toBe("Nombre original");
});

test("sign-up asks for a name and a valid email, and creates nothing until both are right", async ({ page }) => {
  const email = uniqueEmail("registro-invalido");
  await page.goto("/registro");
  await page.getByLabel("Tu nombre").fill("   ");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Escribe tu nombre" })).toHaveText("Escribe tu nombre (máximo 80 caracteres).");
  await expect(page.getByLabel("Correo electrónico")).toHaveValue(email);
  expect(runSqlForEmail(`select count(*) from auth.users where email = :'email';`, email).trim()).toBe("0");

  // The privacy notice is linked, and the login page leads here.
  await expect(page.getByRole("link", { name: "aviso de privacidad" })).toHaveAttribute("href", "/aviso-de-privacidad");
  await page.getByRole("link", { name: "Ya tengo cuenta" }).click();
  await expect(page).toHaveURL("/login");
  await page.getByRole("link", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL("/registro");
});

test("sign-up from one address is limited to 5 per hour, other addresses are not affected", async ({ page }) => {
  // Traefik appends the visitor's address to X-Forwarded-For; the app reads the last entry.
  const address = () => `198.18.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
  const submit = async (email: string) => {
    await page.goto("/registro");
    await page.getByLabel("Tu nombre").fill("Prueba límite");
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
  };

  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
  for (let attempt = 1; attempt <= 5; attempt++) {
    await submit(uniqueEmail(`limite-${attempt}`));
    await expect(page.getByText(/te enviamos un correo con un enlace y un código/)).toBeVisible();
  }
  const sixth = uniqueEmail("limite-6");
  await submit(sixth);
  await expect(page.getByRole("alert").filter({ hasText: "varios intentos" })).toHaveText(
    "Hiciste varios intentos seguidos. Espera una hora y vuelve a intentarlo.",
  );
  expect(runSqlForEmail(`select count(*) from auth.users where email = :'email';`, sixth).trim()).toBe("0");

  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
  await submit(uniqueEmail("limite-otra"));
  await expect(page.getByText(/te enviamos un correo con un enlace y un código/)).toBeVisible();
});

// Turnstile (odd/tasks/e16-turnstile.md S1): the e2e server runs with Cloudflare's always-pass test
// keys, so every login above already goes through the widget. A request without its token is refused
// before anything is emailed.
test("sending a code waits for the bot check, and a request without its token is refused", async ({ page }) => {
  await page.goto("/login");
  const send = page.getByRole("button", { name: "Enviar código" });
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveCount(1);
  await expect(send).toBeEnabled({ timeout: 15_000 });

  await page.getByLabel("Correo electrónico").fill(uniqueEmail("sin-token"));
  await page.locator('input[name="cf-turnstile-response"]').evaluate((input) => {
    (input as HTMLInputElement).value = "";
  });
  await send.click();
  await expect(page.getByText("No pudimos confirmar que eres una persona. Espera a que termine la verificación de seguridad e inténtalo de nuevo.")).toBeVisible();
  // The widget starts over, and with a token the same request goes through.
  await expect(send).toBeEnabled({ timeout: 15_000 });
  await send.click();
  await expect(page.getByLabel(/Código de \d dígitos/)).toBeVisible();
});

test("if the bot check cannot load, the form says what to do instead of staying silent", async ({ page }) => {
  await page.route("https://challenges.cloudflare.com/**", (route) => route.abort());
  await page.goto("/login");
  await expect(
    page.getByText("No pudimos cargar la verificación de seguridad. Revisa tu conexión o desactiva el bloqueador de contenido y recarga la página."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar código" })).toBeDisabled();
});
