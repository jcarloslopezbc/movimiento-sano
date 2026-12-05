import { describe, expect, it, vi } from "vitest";

import { confirmRequest } from "./confirm-request";
import type { ActionLog, ActionRecord, AssistantTool, ConversationStore } from "./ports";

const record: ActionRecord = {
  id: "00000000-0000-4000-8000-0000000000a1", conversationId: "c1", actorId: "u1", tool: "publish_program", input: { programId: "p1" },
  status: "pending", result: null, summary: "Publicar", confirmedBy: null, createdAt: "now",
};

function setup(ownedConversations: string[]) {
  const execute = vi.fn(async () => ({ status: "ok" as const, data: { published: true } }));
  const tool: AssistantTool = { name: "publish_program", description: "d", parameters: {}, kind: "confirm", run: vi.fn(), execute };
  const settle = vi.fn(async () => ({ ...record, status: "confirmed" as const }));
  const actions: ActionLog = { record: vi.fn(async () => record), get: async (id) => (id === "00000000-0000-4000-8000-0000000000a1" ? record : null), settle };
  const conversations = { list: async () => ownedConversations.map((id) => ({ id, title: id, updatedAt: "now" })) } as unknown as ConversationStore;
  return { execute, settle, deps: { tools: [tool], actions, conversations } };
}

describe("confirmRequest", () => {
  it("answers not_found for a malformed id without touching storage", async () => {
    const s = setup(["c1"]);
    const get = vi.spyOn(s.deps.actions, "get");
    expect(await confirmRequest({ actionId: "not-a-uuid", actorId: "u1", decision: "confirm" }, s.deps)).toEqual({ status: "not_found" });
    expect(get).not.toHaveBeenCalled();
  });

  it("runs the confirmation when the action's conversation is the actor's", async () => {
    const s = setup(["c1"]);
    const out = await confirmRequest({ actionId: "00000000-0000-4000-8000-0000000000a1", actorId: "u1", decision: "confirm" }, s.deps);
    expect(out).toEqual({ status: "confirmed", result: { published: true } });
    expect(s.execute).toHaveBeenCalledTimes(1);
  });

  it("answers not_found, without running or settling, when the conversation belongs to someone else", async () => {
    const s = setup(["other"]);
    const out = await confirmRequest({ actionId: "00000000-0000-4000-8000-0000000000a1", actorId: "u2", decision: "confirm" }, s.deps);
    expect(out).toEqual({ status: "not_found" });
    expect(s.execute).not.toHaveBeenCalled();
    expect(s.settle).not.toHaveBeenCalled();
  });

  it("answers not_found for an unknown action", async () => {
    const s = setup(["c1"]);
    expect(await confirmRequest({ actionId: "nope", actorId: "u1", decision: "reject" }, s.deps)).toEqual({ status: "not_found" });
  });

  it("rejects without executing for the owner", async () => {
    const s = setup(["c1"]);
    expect(await confirmRequest({ actionId: "00000000-0000-4000-8000-0000000000a1", actorId: "u1", decision: "reject" }, s.deps)).toEqual({ status: "rejected" });
    expect(s.execute).not.toHaveBeenCalled();
  });
});
