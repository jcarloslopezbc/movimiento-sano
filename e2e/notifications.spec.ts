import { expect, test } from "@playwright/test";

import { createUserWithPassword, runSqlForEmail, SECRET_KEY, signInWithPassword, uniqueEmail } from "./support";

// The student inbox (odd/tasks/push-notifications.md T3, T10): her notices, the unread dot on the
// Cuenta tab, the Avisos row in her personal space and "Marcar todas como leídas". Real push needs
// a browser grant and VAPID keys, so e2e covers the inbox, the dot and the row, not the push.
test.skip(!SECRET_KEY, "Set SUPABASE_SECRET_KEY (local Supabase) to run notifications e2e tests");

const PASSWORD = "avisos de prueba 2026";

function answerOnboarding(email: string) {
  runSqlForEmail(
    `insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
     select id, 'strength', 'home', 'basic', 'no', 'draft-2026-12-04' from auth.users where email = :'email';`,
    email,
  );
}

// Three notices for her inbox: two unread (the badge says 2) and one she read yesterday.
function addNotices(email: string) {
  runSqlForEmail(
    `insert into public.notifications (user_id, audience, kind, title, body, url, priority, dedup_key)
     select id, 'student', 'student.payment_confirmed', 'Pago confirmado', 'Tu programa ya está activo.', '/app', 'urgent', 'e2e-unread'
     from auth.users where email = :'email';
     insert into public.notifications (user_id, audience, kind, title, body, url, priority, dedup_key)
     select id, 'student', 'student.enrollment_granted', 'Ya tienes acceso', 'Sistema de Fuerza Progresiva ya está activo.', '/app', 'urgent', 'e2e-unread-2'
     from auth.users where email = :'email';
     insert into public.notifications (user_id, audience, kind, title, body, url, priority, dedup_key, created_at, read_at)
     select id, 'student', 'student.test', 'Avisos activados', 'Este teléfono ya recibe avisos de Movimiento Sano.', '/app/avisos', 'urgent', 'e2e-read', now() - interval '1 day', now() - interval '1 day'
     from auth.users where email = :'email';`,
    email,
  );
}

test("the inbox shows her notices with the dot on Cuenta and marks them all read", async ({ page }) => {
  const email = uniqueEmail("avisos");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  addNotices(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  // The bar is five tabs again and the unread signal is a dot on Cuenta, not a number (T10).
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link")).toHaveCount(5);
  await expect(page.getByTestId("avisos-dot")).toBeVisible();
  await expect(page.getByTestId("avisos-badge")).toHaveCount(0);

  // The inbox is reached from the Avisos row of her personal space, right after her profile.
  await nav.getByRole("link", { name: "Cuenta" }).click();
  await expect(page).toHaveURL("/app/cuenta");
  const avisosRow = page.getByRole("link", { name: /^Avisos/ });
  await expect(avisosRow).toContainText("2 nuevos");
  await avisosRow.click();
  await expect(page).toHaveURL("/app/avisos");
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeVisible();

  const unread = page.getByRole("link", { name: /Pago confirmado/ });
  const read = page.getByRole("link", { name: /Avisos activados/ });
  await expect(unread).toBeVisible();
  await expect(read).toBeVisible();
  // The dates render in es-MX: today's notice says "Hoy", the read one is dated.
  await expect(page.getByText(/^Hoy \d\d:\d\d$/).first()).toBeVisible();
  await expect(page.getByText(/^(Ayer|\d+ \w+)( \d{4})?( \d\d:\d\d)?$/).first()).toBeVisible();

  // Opening the unread notice from the inbox marks it read: one unread is left, still a dot on
  // Cuenta, announced to screen readers with the same cap the old badge used.
  await unread.click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByTestId("avisos-dot")).toBeVisible();
  await expect(page.getByText("Cuenta, 1 aviso sin leer")).toBeAttached();
  await page.goto("/app/avisos");

  // What she missed is never lost: the inbox keeps every notice.
  await expect(unread).toBeVisible();
  await expect(read).toBeVisible();
  await expect(page.getByRole("link", { name: /Ya tienes acceso/ })).toBeVisible();

  await page.getByRole("button", { name: "Marcar todas como leídas" }).click();
  await expect(page.getByTestId("avisos-dot")).toHaveCount(0);
  await expect(page.getByText("Cuenta, 1 aviso sin leer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Marcar todas como leídas" })).toHaveCount(0);
});

test("an inbox without notices shows the empty state", async ({ page }) => {
  const email = uniqueEmail("avisos-vacia");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  await expect(page.getByTestId("avisos-dot")).toHaveCount(0);
  await page.goto("/app/cuenta");
  await expect(page.getByRole("link", { name: /^Avisos/ })).toContainText("Al día");
  await page.goto("/app/avisos");
  await expect(page.getByText("Todo tranquilo")).toBeVisible();
  await expect(
    page.getByText("Te avisamos aquí cuando tengas algo pendiente en tu programa."),
  ).toBeVisible();
});

test.skip(
  Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
  "the server of this e2e run never has VAPID keys",
);
test("without VAPID keys Today carries no notices block and the account screen keeps the card quiet", async ({ page }) => {
  const email = uniqueEmail("avisos-cuenta");
  await createUserWithPassword(email, PASSWORD);
  answerOnboarding(email);
  await signInWithPassword(page, email, PASSWORD);
  await expect(page).toHaveURL("/app");

  // There is nothing to do on Today without keys: no block at all, no empty gap (T10).
  await expect(page.getByRole("heading", { name: "Avisos en tu teléfono" })).toHaveCount(0);

  await page.goto("/app/cuenta");
  await expect(page.getByRole("link", { name: /^Avisos/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Avisos en tu teléfono" })).toBeVisible();
  await expect(page.getByText("Los avisos a tu teléfono todavía no están disponibles.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Activar avisos en este teléfono" })).toHaveCount(0);
});
