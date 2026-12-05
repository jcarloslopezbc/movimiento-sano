import { describe, expect, it, vi } from "vitest";

import { MAX_CHAT_TEXT, startChatTurn, type ChatStreamEvent } from "./chat-turn";
import type { ActionLog, AssistantSettings, ChatMessage, ChatModel, ConversationStore } from "./ports";

function setup(options: { existing?: string[]; history?: ChatMessage[]; model?: string } = {}) {
  const complete = vi.fn<ChatModel["complete"]>(async () => ({ message: { role: "assistant", content: "Hola, coach." }, finish: "stop" }));
  const chat: ChatModel = { complete };
  const append = vi.fn(async () => {});
  const create = vi.fn(async ({ title }: { ownerId: string; title: string }) => ({ id: "new-conv", title, updatedAt: "now" }));
  const conversations: ConversationStore = {
    create,
    list: async () => (options.existing ?? []).map((id) => ({ id, title: id, updatedAt: "now" })),
    messages: async () => options.history ?? [],
    append,
  };
  const settings: AssistantSettings = { model: async () => options.model ?? "vendor/model:free", setModel: vi.fn() };
  const actions = { record: vi.fn(), get: vi.fn(), settle: vi.fn() } as unknown as ActionLog;
  return { chat, complete, conversations, settings, actions, append, create, deps: { chat, conversations, settings, actions, tools: [] } };
}

async function run(s: ReturnType<typeof setup>, input: { conversationId?: string; text: string }) {
  const started = await startChatTurn({ actorId: "u1", ...input }, s.deps);
  const events: ChatStreamEvent[] = [];
  if (started.status === "ready") await started.run((event) => events.push(event));
  return { started, events };
}

describe("startChatTurn", () => {
  it("creates the conversation titled with the first 60 characters and streams its id first", async () => {
    const s = setup();
    const text = "x".repeat(80);
    const { events } = await run(s, { text });
    expect(s.create).toHaveBeenCalledWith({ ownerId: "u1", title: "x".repeat(60) });
    expect(events[0]).toEqual({ type: "conversation", id: "new-conv" });
    expect(events.at(-1)).toEqual({ type: "reply", text: "Hola, coach." });
  });

  it("reads the model from the settings and persists the user and assistant messages", async () => {
    const s = setup({ model: "nvidia/x:free" });
    await run(s, { text: "hola" });
    expect(s.complete.mock.calls[0]![0].model).toBe("nvidia/x:free");
    expect(s.append).toHaveBeenCalledWith("new-conv", [
      { role: "user", content: "hola" },
      { role: "assistant", content: "Hola, coach." },
    ]);
  });

  it("continues an owned conversation with its history and does not create another", async () => {
    const history: ChatMessage[] = [{ role: "user", content: "antes" }, { role: "assistant", content: "ok" }];
    const s = setup({ existing: ["c1"], history });
    const { events } = await run(s, { conversationId: "c1", text: "sigue" });
    expect(s.create).not.toHaveBeenCalled();
    expect(events[0]).toEqual({ type: "conversation", id: "c1" });
    expect(s.complete.mock.calls[0]![0].messages.slice(1, 3)).toEqual(history);
    expect(s.append).toHaveBeenCalledWith("c1", expect.any(Array));
  });

  it("refuses a conversation that is not the actor's", async () => {
    const s = setup({ existing: ["other"] });
    const { started } = await run(s, { conversationId: "c-foreign", text: "hola" });
    expect(started).toEqual({ status: "not_found" });
    expect(s.complete).not.toHaveBeenCalled();
    expect(s.append).not.toHaveBeenCalled();
  });

  it("rejects empty and oversized text before touching anything", async () => {
    const s = setup();
    expect((await run(s, { text: "   " })).started).toEqual({ status: "invalid" });
    expect((await run(s, { text: "x".repeat(MAX_CHAT_TEXT + 1) })).started).toEqual({ status: "invalid" });
    expect(s.create).not.toHaveBeenCalled();
  });

  it("streams step events in order, then the reply", async () => {
    const s = setup();
    s.complete
      .mockResolvedValueOnce({ message: { role: "assistant", content: null, toolCalls: [{ id: "t1", name: "list_programs", arguments: "{}" }] }, finish: "tool_calls" })
      .mockResolvedValueOnce({ message: { role: "assistant", content: "Tienes 2." }, finish: "stop" });
    const tool = { name: "list_programs", description: "d", parameters: {}, kind: "read" as const, run: async () => ({ status: "ok" as const, data: [] }) };
    s.actions.record = vi.fn(async () => ({ id: "a1" })) as unknown as ActionLog["record"];
    const started = await startChatTurn({ actorId: "u1", text: "lista" }, { ...s.deps, tools: [tool] });
    const events: ChatStreamEvent[] = [];
    if (started.status === "ready") await started.run((e) => events.push(e));
    expect(events.map((e) => e.type)).toEqual(["conversation", "tool", "reply"]);
  });

  it("still persists the user message and reports the error when the model fails", async () => {
    const s = setup();
    const { ModelRateLimitedError } = await import("./ports");
    s.complete.mockRejectedValueOnce(new ModelRateLimitedError("429"));
    const { events } = await run(s, { text: "límite" });
    expect(events.at(-1)).toMatchObject({ type: "error", code: "rate_limited" });
    expect(s.append).toHaveBeenCalledWith("new-conv", [{ role: "user", content: "límite" }]);
  });
});
