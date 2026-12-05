import { runAssistant } from "./run-assistant";
import type { ActionLog, AssistantEvent, AssistantSettings, AssistantTool, ChatModel, ConversationStore } from "./ports";

export const MAX_CHAT_TEXT = 4000;
const TITLE_CHARS = 60;

// What the chat endpoint streams as NDJSON: the conversation id first, then the loop's events.
export type ChatStreamEvent = { type: "conversation"; id: string } | AssistantEvent;

export type ChatTurnDeps = {
  chat: ChatModel;
  conversations: ConversationStore;
  settings: AssistantSettings;
  actions: ActionLog;
  tools: AssistantTool[];
};

export type StartedChatTurn =
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "ready"; conversationId: string; run: (emit: (event: ChatStreamEvent) => void) => Promise<void> };

// One coach message (S1): checks the input and the conversation's owner (or opens a new one) so the
// route can still answer with a plain status; `run` then streams the turn and stores its messages.
export async function startChatTurn(
  input: { actorId: string; conversationId?: string; text: string },
  deps: ChatTurnDeps,
): Promise<StartedChatTurn> {
  const text = input.text.trim();
  if (!text || text.length > MAX_CHAT_TEXT) return { status: "invalid" };

  let conversationId = input.conversationId;
  if (conversationId) {
    const owned = await deps.conversations.list(input.actorId);
    if (!owned.some((c) => c.id === conversationId)) return { status: "not_found" };
  } else {
    conversationId = (await deps.conversations.create({ ownerId: input.actorId, title: text.slice(0, TITLE_CHARS) })).id;
  }
  const id = conversationId;

  return {
    status: "ready",
    conversationId: id,
    async run(emit) {
      emit({ type: "conversation", id });
      const [history, model] = await Promise.all([deps.conversations.messages(id), deps.settings.model()]);
      const added = await runAssistant({
        conversationId: id,
        actorId: input.actorId,
        userText: text,
        model,
        history,
        tools: deps.tools,
        chat: deps.chat,
        actions: deps.actions,
        onEvent: emit,
      });
      await deps.conversations.append(id, added);
    },
  };
}
