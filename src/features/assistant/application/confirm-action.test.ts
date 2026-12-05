import { describe, expect, it, vi } from "vitest";

import type { ActionLog, ActionRecord, AssistantTool } from "./ports";
import { confirmAction } from "./confirm-action";

const pending: ActionRecord = {
  id: "a1", conversationId: "c1", actorId: "u1", tool: "publish_program", input: { programId: "p1" },
  status: "pending", result: null, summary: "Publicar", confirmedBy: null, createdAt: "now",
};

function setup(record: ActionRecord | null = pending, execute?: AssistantTool["execute"]) {
  const tool: AssistantTool = {
    name: "publish_program", description: "d", parameters: {}, kind: "confirm",
    run: vi.fn(), execute: execute ?? vi.fn(async () => ({ status: "ok" as const, data: { published: true } })),
  };
  const settle = vi.fn(async (id: string, u: Parameters<ActionLog["settle"]>[1]) => (record ? ({ ...record, ...u } as ActionRecord) : null));
  const actions: ActionLog = { record: vi.fn(), get: async () => record, settle };
  return { tool, actions, settle };
}

describe("confirmAction", () => {
  it("executes once with the stored input and settles as confirmed", async () => {
    const s = setup();
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [s.tool], actions: s.actions });
    expect(s.tool.execute).toHaveBeenCalledTimes(1);
    expect(s.tool.execute).toHaveBeenCalledWith({ programId: "p1" }, { actorId: "u2", conversationId: "c1" });
    // Claimed first (atomic), then executed; the outcome is audited as its own row.
    expect(s.settle).toHaveBeenCalledWith("a1", { status: "confirmed", result: null, confirmedBy: "u2" });
    expect(s.settle.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(s.tool.execute!).mock.invocationCallOrder[0]!);
    expect(s.actions.record).toHaveBeenCalledWith({
      conversationId: "c1", actorId: "u2", tool: "publish_program", input: { programId: "p1" },
      status: "done", result: { confirmedAction: "a1", data: { published: true } }, summary: "Publicar",
    });
    expect(out).toEqual({ status: "confirmed", result: { published: true } });
  });

  it("settles as failed when the tool returns an error or throws", async () => {
    const s = setup(pending, vi.fn(async () => ({ status: "error" as const, message: "Falta precio" })));
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [s.tool], actions: s.actions });
    expect(s.actions.record).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed", result: { confirmedAction: "a1", error: "Falta precio" },
    }));
    expect(out).toEqual({ status: "failed", message: "Falta precio" });

    const t = setup(pending, vi.fn(async () => { throw new Error("db"); }));
    const out2 = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [t.tool], actions: t.actions });
    expect(out2.status).toBe("failed");
  });

  it("rejects without executing", async () => {
    const s = setup();
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "reject", tools: [s.tool], actions: s.actions });
    expect(s.tool.execute).not.toHaveBeenCalled();
    expect(s.settle).toHaveBeenCalledWith("a1", { status: "rejected", result: null, confirmedBy: "u2" });
    expect(out).toEqual({ status: "rejected" });
  });

  it("refuses an already settled action", async () => {
    const s = setup({ ...pending, status: "confirmed" });
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [s.tool], actions: s.actions });
    expect(out).toEqual({ status: "not_pending" });
    expect(s.tool.execute).not.toHaveBeenCalled();
    expect(s.settle).not.toHaveBeenCalled();
  });

  it("refuses a missing action and a non-confirm tool", async () => {
    const s = setup(null);
    expect(await confirmAction({ actionId: "x", actorId: "u", decision: "confirm", tools: [s.tool], actions: s.actions })).toEqual({ status: "not_found" });
    const r = setup({ ...pending, tool: "list_programs" });
    r.tool.name = "list_programs";
    r.tool.kind = "read";
    delete r.tool.execute;
    expect(await confirmAction({ actionId: "a1", actorId: "u", decision: "confirm", tools: [r.tool], actions: r.actions })).toEqual({ status: "not_confirmable" });
    expect(r.actions.settle).not.toHaveBeenCalled();
  });

  it("confirms a draft tool that implements execute (S6b)", async () => {
    const s = setup({ ...pending, tool: "edit_block" });
    s.tool.name = "edit_block";
    s.tool.kind = "draft";
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [s.tool], actions: s.actions });
    expect(s.tool.execute).toHaveBeenCalledTimes(1);
    expect(out.status).toBe("confirmed");
  });

  it("does not report success when another request settled it first", async () => {
    const s = setup();
    s.settle.mockResolvedValueOnce(null);
    const out = await confirmAction({ actionId: "a1", actorId: "u2", decision: "confirm", tools: [s.tool], actions: s.actions });
    expect(out).toEqual({ status: "not_pending" });
    // A double click or a second tab never runs the change twice.
    expect(s.tool.execute).not.toHaveBeenCalled();
  });
});
