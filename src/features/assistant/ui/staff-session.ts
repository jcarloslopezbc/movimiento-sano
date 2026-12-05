import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { isStaff } from "@/features/profiles/domain/role";
import { readOwnRole } from "@/features/profiles/infrastructure/supabase-profile-reader";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { createSupabaseActionLog } from "../infrastructure/supabase-action-log";
import { createSupabaseAssistantSettings } from "../infrastructure/supabase-assistant-settings";
import { createSupabaseConversationStore } from "../infrastructure/supabase-conversation-store";
import { createOpenRouterChatModel, readOpenRouterEnv } from "../infrastructure/openrouter-chat-model";
import { createAssistantTools } from "../tools/create-assistant-tools";

export type StaffSession =
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "ok"; userId: string; supabase: SupabaseClient };

// The staff check for fetch callers: a status the route turns into 401/403 JSON instead of the
// redirects of requireStaff (which are for pages).
export async function readStaffSession(): Promise<StaffSession> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") return { status: "unauthenticated" };
  const role = await readOwnRole(supabase, userId);
  if (!role || !isStaff(role)) return { status: "forbidden" };
  return { status: "ok", userId, supabase };
}

// Adapters of the assistant over the request's staff client (RLS applies on top of the check).
export function assistantStorage(supabase: SupabaseClient) {
  return {
    conversations: createSupabaseConversationStore(supabase),
    actions: createSupabaseActionLog(supabase),
    settings: createSupabaseAssistantSettings(supabase),
  };
}

export function assistantDeps(supabase: SupabaseClient) {
  return {
    ...assistantStorage(supabase),
    chat: createOpenRouterChatModel(readOpenRouterEnv()),
    tools: createAssistantTools(supabase),
  };
}

export function denied(session: Exclude<StaffSession, { status: "ok" }>): Response {
  return session.status === "unauthenticated"
    ? Response.json({ error: "unauthenticated" }, { status: 401 })
    : Response.json({ error: "forbidden" }, { status: 403 });
}
