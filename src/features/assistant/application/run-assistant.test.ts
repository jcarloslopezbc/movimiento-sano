import { describe, expect, it, vi } from "vitest";

import {
  ModelRateLimitedError,
  ModelUnavailableError,
  type ActionLog,
  type ActionRecord,
  type AssistantEvent,
  type AssistantTool,
  type ChatMessage,
  type ChatModel,
  type ModelReply,
} from "./ports";
import { MAX_MODEL_CALLS, runAssistant } from "./run-assistant";

const call = (id: string, name: string, args = "{}"): ModelReply => ({
  message: { role: "assistant", content: null, toolCalls: [{ id, name, arguments: args }] },
  finish: "tool_calls",
});
const text = (content: string): ModelReply => ({ message: { role: "assistant", content }, finish: "stop" });

function fakeChat(script: (ModelReply | Error)[]) {
  const seen: ChatMessage[][] = [];
  const choices: (string | undefined)[] = [];
  let i = 0;
  const chat: ChatModel = {
    async complete({ messages, toolChoice }) {
      seen.push(messages);
      choices.push(toolChoice);
      const next = script[Math.min(i++, script.length - 1)]!;
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { chat, seen, choices, calls: () => i };
}

function fakeActions() {
  const records: ActionRecord[] = [];
  const actions: ActionLog = {
    async record(entry) {
      const r: ActionRecord = { id: `a${records.length + 1}`, confirmedBy: null, createdAt: "now", ...entry, summary: entry.summary ?? null };
      records.push(r);
      return r;
    },
    async get(id) {
      return records.find((r) => r.id === id) ?? null;
    },
    async settle() {
      return null;
    },
  };
  return { actions, records };
}

type RunFn = ReturnType<typeof vi.fn<AssistantTool["run"]>>;
const readTool = (run: RunFn = vi.fn<AssistantTool["run"]>(async () => ({ status: "ok", data: { programs: ["A"] } }))): AssistantTool & { run: RunFn } => ({
  name: "list_programs",
  description: "d",
  parameters: {},
  kind: "read",
  run,
});
const confirmTool = (): AssistantTool => ({
  name: "publish_program",
  description: "d",
  parameters: {},
  kind: "confirm",
  run: vi.fn(async (input) => ({ status: "needs_confirmation" as const, proposal: { summary: "Publicar Fuerza", input } })),
  execute: vi.fn(async () => ({ status: "ok" as const, data: {} })),
});

function setup(script: (ModelReply | Error)[], tools: AssistantTool[]) {
  const { chat, seen, choices, calls } = fakeChat(script);
  const { actions, records } = fakeActions();
  const events: AssistantEvent[] = [];
  const run = () =>
    runAssistant({ conversationId: "c1", actorId: "u1", userText: "hola", model: "m", history: [], tools, chat, actions, onEvent: (e) => events.push(e) });
  return { run, events, records, seen, choices, calls };
}

describe("runAssistant", () => {
  it("runs a tool, returns its JSON result to the model and replies", async () => {
    const tool = readTool();
    const s = setup([call("t1", "list_programs", '{"q":1}'), text("Tienes un programa")], [tool]);
    const out = await s.run();

    expect(tool.run).toHaveBeenCalledWith({ q: 1 }, { actorId: "u1", conversationId: "c1" });
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "tool", "assistant"]);
    expect(out[2]).toEqual({ role: "tool", toolCallId: "t1", content: JSON.stringify({ programs: ["A"] }) });
    expect(s.events).toEqual([{ type: "tool", name: "list_programs", status: "ok" }, { type: "reply", text: "Tienes un programa" }]);
    expect(s.records).toMatchObject([{ tool: "list_programs", status: "done", input: { q: 1 }, result: { programs: ["A"] } }]);
    const first = s.seen[0]!;
    expect(first[0]!.role).toBe("system");
    expect((first[0]! as { content: string }).content).toMatch(/\/admin\/pagos/);
    expect(first.at(-1)).toEqual({ role: "user", content: "hola" });
  });

  it("includes prior history after the system prompt", async () => {
    const s = setup([text("ok")], []);
    const { chat, seen } = fakeChat([text("ok")]);
    await runAssistant({ conversationId: "c", actorId: "u", userText: "x", model: "m", history: [{ role: "user", content: "antes" }], tools: [], chat, actions: fakeActions().actions, onEvent: () => {} });
    expect(seen[0]!.map((m) => m.role)).toEqual(["system", "user", "user"]);
    void s;
  });

  it("answers an unknown tool with an error result and keeps going", async () => {
    const s = setup([call("t1", "drop_database"), text("No puedo")], [readTool()]);
    const out = await s.run();
    expect(JSON.parse((out[2]! as { content: string }).content).error).toMatch(/drop_database/);
    expect(s.events[0]).toEqual({ type: "tool", name: "drop_database", status: "error" });
    expect(s.records[0]).toMatchObject({ tool: "drop_database", status: "failed" });
  });

  it("reports invalid JSON arguments back to the model without running the tool", async () => {
    const tool = readTool();
    const s = setup([call("t1", "list_programs", "{nope"), text("ok")], [tool]);
    const out = await s.run();
    expect(tool.run).not.toHaveBeenCalled();
    expect(JSON.parse((out[2]! as { content: string }).content).error).toMatch(/JSON/);
    expect(s.records[0]!.status).toBe("failed");
  });

  it("records a tool error outcome as failed and a thrown tool as failed", async () => {
    const bad = readTool(vi.fn<AssistantTool["run"]>(async () => ({ status: "error", message: "Programa no existe" })));
    const boom = { ...readTool(), name: "boom", run: vi.fn(async () => { throw new Error("db down"); }) } as AssistantTool;
    const s = setup([call("t1", "list_programs"), call("t2", "boom"), text("listo")], [bad, boom]);
    await s.run();
    expect(s.records.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(s.events.filter((e) => e.type === "tool").map((e) => (e as { status: string }).status)).toEqual(["error", "error"]);
  });

  it("records a confirm-kind proposal as pending, emits it and does not execute", async () => {
    const tool = confirmTool();
    const s = setup([call("t1", "publish_program", '{"programId":"p1"}'), text("Espero tu confirmación")], [tool]);
    const out = await s.run();

    expect(tool.execute).not.toHaveBeenCalled();
    expect(s.records).toMatchObject([{ tool: "publish_program", status: "pending", summary: "Publicar Fuerza", input: { programId: "p1" } }]);
    expect(s.events[0]).toEqual({ type: "proposal", actionId: "a1", summary: "Publicar Fuerza" });
    expect(JSON.parse((out[2]! as { content: string }).content)).toMatchObject({ status: "awaiting_confirmation" });
  });

  it("records a draft tool's needs_confirmation as pending when it implements execute (S6b)", async () => {
    const draft: AssistantTool = { ...confirmTool(), name: "edit_block", kind: "draft" };
    const s = setup([call("t1", "edit_block", '{"blockId":"b1"}'), text("Espero tu confirmación")], [draft]);
    const out = await s.run();

    expect(draft.execute).not.toHaveBeenCalled();
    expect(s.records).toMatchObject([{ tool: "edit_block", status: "pending", summary: "Publicar Fuerza", input: { blockId: "b1" } }]);
    expect(s.events[0]).toEqual({ type: "proposal", actionId: "a1", summary: "Publicar Fuerza" });
    expect(JSON.parse((out[2]! as { content: string }).content)).toMatchObject({ status: "awaiting_confirmation" });
  });

  it("fails a needs_confirmation from a tool that cannot execute it", async () => {
    const noExecute: AssistantTool = { ...confirmTool(), kind: "draft", execute: undefined };
    const s = setup([call("t1", "publish_program", "{}"), text("ok")], [noExecute]);
    await s.run();
    expect(s.records.map((r) => r.status)).toEqual(["failed"]);
  });

  it("truncates huge tool results", async () => {
    const big = readTool(vi.fn<AssistantTool["run"]>(async () => ({ status: "ok", data: "x".repeat(50_000) })));
    const out = await setup([call("t1", "list_programs"), text("ok")], [big]).run();
    expect((out[2]! as { content: string }).content.length).toBeLessThan(21_000);
  });

  it("tells the coach when the model quota is exhausted (S4)", async () => {
    const s = setup([new ModelRateLimitedError("x")], []);
    const out = await s.run();
    expect(s.events).toEqual([{ type: "error", code: "rate_limited", message: "Se agotó el uso del modelo por ahora. Inténtalo más tarde." }]);
    expect(out).toEqual([{ role: "user", content: "hola" }]);
  });

  it("reports an unavailable model", async () => {
    const s = setup([new ModelUnavailableError("x")], []);
    await s.run();
    expect(s.events[0]).toMatchObject({ type: "error", code: "unavailable" });
  });

  it("asks for a tool-free summary on the last allowed call instead of failing", async () => {
    const tool = readTool();
    const script = [...Array.from({ length: MAX_MODEL_CALLS - 1 }, (_, i) => call(`t${i}`, "list_programs")), text("Hice 7 consultas; falta X. Escribe continúa.")];
    const s = setup(script, [tool]);
    const out = await s.run();

    expect(s.calls()).toBe(MAX_MODEL_CALLS);
    expect(tool.run).toHaveBeenCalledTimes(MAX_MODEL_CALLS - 1);
    expect(s.choices.slice(0, -1).every((c) => c === undefined || c === "auto")).toBe(true);
    expect(s.choices.at(-1)).toBe("none");
    const last = s.seen.at(-1)!.at(-1)!;
    expect(last.role).toBe("system");
    expect((last as { content: string }).content).toMatch(/continúa/);
    expect(s.events.at(-1)).toEqual({ type: "reply", text: "Hice 7 consultas; falta X. Escribe continúa." });
    expect(s.events.some((e) => e.type === "error")).toBe(false);
    expect(out.at(-1)).toEqual({ role: "assistant", content: "Hice 7 consultas; falta X. Escribe continúa." });
    expect(out.some((m) => m.role === "system")).toBe(false);
  });

  it("stops at the step cap without running or storing tool calls from the summary call", async () => {
    const tool = readTool();
    const s = setup([call("t", "list_programs")], [tool]);
    const out = await s.run();

    expect(s.calls()).toBe(MAX_MODEL_CALLS);
    expect(tool.run).toHaveBeenCalledTimes(MAX_MODEL_CALLS - 1);
    expect(s.events.at(-1)).toMatchObject({ type: "error", code: "too_many_steps" });
    expect(out.at(-1)!.role).toBe("tool");
    expect(out.filter((m) => m.role === "assistant")).toHaveLength(MAX_MODEL_CALLS - 1);
  });
});
