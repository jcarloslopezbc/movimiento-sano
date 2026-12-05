import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChatMessage, ConversationStore, ConversationSummary } from "../application/ports";

const TITLE_MAX = 120;

type ConversationRow = { id: string; title: string; updated_at: string };

const toSummary = (row: ConversationRow): ConversationSummary => ({ id: row.id, title: row.title, updatedAt: row.updated_at });

// RLS scopes everything to the signed-in staff member's own conversations.
export function createSupabaseConversationStore(supabase: SupabaseClient): ConversationStore {
  return {
    async create({ ownerId, title }) {
      const { data, error } = await supabase
        .from("agent_conversations")
        .insert({ owner_id: ownerId, title: title.trim().slice(0, TITLE_MAX) })
        .select("id, title, updated_at")
        .single();
      if (error) throw new Error(error.message);
      return toSummary(data as ConversationRow);
    },

    async list(ownerId) {
      const { data, error } = await supabase
        .from("agent_conversations")
        .select("id, title, updated_at")
        .eq("owner_id", ownerId)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as ConversationRow[]).map(toSummary);
    },

    async messages(conversationId) {
      const { data, error } = await supabase
        .from("agent_messages")
        .select("message")
        .eq("conversation_id", conversationId)
        .order("id", { ascending: true });
      if (error) throw new Error(error.message);
      return ((data ?? []) as { message: ChatMessage }[]).map((row) => row.message);
    },

    async append(conversationId, messages) {
      if (messages.length === 0) return;
      const { error } = await supabase
        .from("agent_messages")
        .insert(messages.map((message) => ({ conversation_id: conversationId, message })));
      if (error) throw new Error(error.message);
    },
  };
}
