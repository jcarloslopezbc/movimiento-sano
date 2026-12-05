import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseAlertRepository, createSupabaseDashboardSource } from "@/features/alerts/infrastructure/supabase-alert-repository";
import { readEmails, readPendingTransferTotals } from "@/features/coach-admin/ui/payment-data";
import { createBunnyVideoLibrary, readBunnyEnv } from "@/features/program/infrastructure/bunny-video-library";
import { createSupabaseContentRepository } from "@/features/program/infrastructure/supabase-content-repository";
import { accessToday } from "@/features/workout-session/domain/today";

import type { AssistantTool } from "../application/ports";
import { buildAssistantTools } from "./build-assistant-tools";

// Wires the tools to the request's staff Supabase client. The caller has already passed
// requireStaff; RLS lets only staff read and write this content.
export function createAssistantTools(supabase: SupabaseClient): AssistantTool[] {
  const bunny = readBunnyEnv();
  return buildAssistantTools({
    content: createSupabaseContentRepository(supabase),
    library: bunny ? createBunnyVideoLibrary(bunny) : null,
    alerts: createSupabaseAlertRepository(supabase, readEmails),
    dashboard: createSupabaseDashboardSource(supabase, { emails: readEmails, pendingTransfers: readPendingTransferTotals }),
    today: accessToday,
  });
}
