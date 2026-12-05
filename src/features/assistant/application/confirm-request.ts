import { confirmAction, type ConfirmOutcome } from "./confirm-action";
import type { ActionLog, AssistantTool, ConversationStore } from "./ports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The coach's decision on a proposal, only for proposals raised in her own conversations: an action of
// someone else's conversation looks like an unknown one (RLS lets any staff read agent_actions).
export async function confirmRequest(
  input: { actionId: string; actorId: string; decision: "confirm" | "reject" },
  deps: { tools: AssistantTool[]; actions: ActionLog; conversations: ConversationStore },
): Promise<ConfirmOutcome> {
  if (!UUID.test(input.actionId)) return { status: "not_found" };
  const record = await deps.actions.get(input.actionId);
  if (!record) return { status: "not_found" };
  const owned = await deps.conversations.list(input.actorId);
  if (!owned.some((c) => c.id === record.conversationId)) return { status: "not_found" };
  return confirmAction({ ...input, tools: deps.tools, actions: deps.actions });
}
