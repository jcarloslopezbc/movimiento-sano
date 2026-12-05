import type { SupabaseClient } from "@supabase/supabase-js";

import type { ActionLog, ActionRecord, ActionStatus } from "../application/ports";

type ActionRow = {
  id: string;
  conversation_id: string;
  actor_id: string;
  tool: string;
  input: unknown;
  status: ActionStatus;
  result: unknown;
  summary: string | null;
  confirmed_by: string | null;
  created_at: string;
};

const toRecord = (row: ActionRow): ActionRecord => ({
  id: row.id,
  conversationId: row.conversation_id,
  actorId: row.actor_id,
  tool: row.tool,
  input: row.input,
  status: row.status,
  result: row.result,
  summary: row.summary,
  confirmedBy: row.confirmed_by,
  createdAt: row.created_at,
});

export function createSupabaseActionLog(supabase: SupabaseClient): ActionLog {
  return {
    async record(entry) {
      const { data, error } = await supabase
        .from("agent_actions")
        .insert({
          conversation_id: entry.conversationId,
          actor_id: entry.actorId,
          tool: entry.tool,
          input: entry.input,
          status: entry.status,
          result: entry.result,
          summary: entry.summary ?? null,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return toRecord(data as ActionRow);
    },

    async get(id) {
      const { data, error } = await supabase.from("agent_actions").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toRecord(data as ActionRow) : null;
    },

    // The database records who confirmed (auth.uid()) and settles a pending action only once.
    async settle(id, update) {
      const { data, error } = await supabase.rpc("settle_agent_action", {
        action: id,
        new_status: update.status,
        new_result: update.result,
      });
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as ActionRow[];
      return rows[0] ? toRecord(rows[0]) : null;
    },
  };
}
