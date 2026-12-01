import "server-only";

import type { ContentRepository } from "@/features/program/application/ports";
import { createSupabaseContentRepository } from "@/features/program/infrastructure/supabase-content-repository";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

export const PROGRAMS_PATH = "/admin/programas";
export const EXERCISES_PATH = "/admin/ejercicios";

// Content storage for a staff request. Checks the role first (students go to /app, visitors to
// /login), so every page and Server Action of the CMS authorizes on its own; RLS checks again.
export async function staffContentRepository(): Promise<ContentRepository> {
  await requireStaff();
  return createSupabaseContentRepository(await createServerSupabase());
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ids reach actions from the browser: anything that is not a uuid cannot name a row.
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
