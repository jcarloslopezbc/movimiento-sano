import { execFileSync } from "node:child_process";

import { expect, type Page } from "@playwright/test";

// Shared helpers for e2e tests against local Supabase (`supabase start`).
export const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
// Local Supabase database container, used to run SQL as postgres (roles, sessions, fixtures).
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_movimiento-sano";

export function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function createStudent(email: string) {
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

// Creates a confirmed account with a password (no email round trip) and returns its id.
export async function createUserWithPassword(email: string, password: string): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY!,
      Authorization: `Bearer ${SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, email_confirm: true, password }),
  });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: string }).id;
}

export async function signInWithPassword(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar con contraseña" }).click();
  // Wait for the password step; filling earlier would type into the replaced email form.
  await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

// Runs SQL on the local database as postgres. The email travels as a psql variable
// (`:'email'`), never inside the SQL text.
// Runs SQL as postgres with :'email' set; returns what psql printed (unaligned, tuples only).
export function runSqlForEmail(sql: string, email: string): string {
  try {
    return execFileSync(
      "docker",
      ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1", "-v", `email=${email}`],
      { input: sql, stdio: ["pipe", "pipe", "pipe"], encoding: "utf8" },
    ).trim();
  } catch (error) {
    throw new Error(
      `SQL failed in the "${DB_CONTAINER}" container (is local Supabase running? set SUPABASE_DB_CONTAINER if it has another name): ${String((error as { stderr?: Buffer }).stderr ?? "").trim()}`,
      { cause: error },
    );
  }
}
