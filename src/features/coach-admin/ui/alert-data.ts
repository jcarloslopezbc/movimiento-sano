import "server-only";

import { createSupabaseAlertRepository, createSupabaseDashboardSource } from "@/features/alerts/infrastructure/supabase-alert-repository";
import { readCoachDashboard, type CoachDashboard } from "@/features/alerts/application/read-dashboard";
import type { AlertSettings } from "@/features/alerts/domain/settings";
import { createSupabaseProgressRepository } from "@/features/progress/infrastructure/supabase-progress-repository";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { accessToday } from "@/features/workout-session/domain/today";

import { readEmails, readPendingTransferTotals } from "./payment-data";

// What /admin and /admin/alertas read, always after the staff check (RLS lets only staff read alerts).

export async function staffAlertRepository() {
  const { role } = await requireStaff();
  return { role, repository: createSupabaseAlertRepository(await createServerSupabase(), readEmails) };
}

export async function loadDashboard(): Promise<{ email: string; role: string; today: string; dashboard: CoachDashboard }> {
  const { email, role } = await requireStaff();
  const supabase = await createServerSupabase();
  const today = accessToday();
  const dashboard = await readCoachDashboard(
    {
      source: createSupabaseDashboardSource(supabase, { emails: readEmails, pendingTransfers: readPendingTransferTotals }),
      progress: createSupabaseProgressRepository(supabase),
      alerts: createSupabaseAlertRepository(supabase, readEmails),
    },
    today,
  );
  return { email, role, today, dashboard };
}

export async function loadAlertSettings(): Promise<AlertSettings> {
  const { repository } = await staffAlertRepository();
  return repository.settings();
}

// The sidebar badge: alerts the coach has not resolved (open or reviewed).
export async function countUnresolvedAlerts(): Promise<number> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const { count, error } = await supabase.from("alerts").select("id", { count: "exact", head: true }).in("status", ["open", "acknowledged"]);
  if (error) throw new Error(`Could not count the alerts: ${error.message}`, { cause: error });
  return count ?? 0;
}
