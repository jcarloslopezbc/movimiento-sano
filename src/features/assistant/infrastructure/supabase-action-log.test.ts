import { describe, expect, it } from "vitest";

import { createSupabaseActionLog } from "./supabase-action-log";
import { fakeSupabase } from "./supabase-fake";

const row = {
  id: "a1",
  conversation_id: "c1",
  actor_id: "u1",
  tool: "publish_program",
  input: { programId: "p" },
  status: "pending",
  result: null,
  summary: "Publish",
  confirmed_by: null,
  created_at: "2026-12-05T10:00:00Z",
};
const record = {
  id: "a1",
  conversationId: "c1",
  actorId: "u1",
  tool: "publish_program",
  input: { programId: "p" },
  status: "pending",
  result: null,
  summary: "Publish",
  confirmedBy: null,
  createdAt: "2026-12-05T10:00:00Z",
};

describe("createSupabaseActionLog", () => {
  it("records an entry and maps the stored row", async () => {
    const { client, calls } = fakeSupabase({ data: row, error: null });
    const saved = await createSupabaseActionLog(client).record({
      conversationId: "c1",
      actorId: "u1",
      tool: "publish_program",
      input: { programId: "p" },
      status: "pending",
      result: null,
      summary: "Publish",
    });
    expect(saved).toEqual(record);
    expect(calls.find((c) => c.method === "insert")?.args[0]).toEqual({
      conversation_id: "c1",
      actor_id: "u1",
      tool: "publish_program",
      input: { programId: "p" },
      status: "pending",
      result: null,
      summary: "Publish",
    });
  });

  it("gets an action by id, or null when it is not visible", async () => {
    expect(await createSupabaseActionLog(fakeSupabase({ data: row, error: null }).client).get("a1")).toEqual(record);
    expect(await createSupabaseActionLog(fakeSupabase({ data: null, error: null }).client).get("zz")).toBeNull();
  });

  it("settles through the settle_agent_action function", async () => {
    const { client, calls } = fakeSupabase({ data: [{ ...row, status: "confirmed", confirmed_by: "u2" }], error: null });
    const settled = await createSupabaseActionLog(client).settle("a1", { status: "confirmed", result: { ok: true }, confirmedBy: "u2" });
    expect(settled).toEqual({ ...record, status: "confirmed", confirmedBy: "u2" });
    expect(calls).toContainEqual({ method: "rpc", args: ["settle_agent_action", { action: "a1", new_status: "confirmed", new_result: { ok: true } }] });
  });

  it("returns null when the action was not pending anymore", async () => {
    const { client } = fakeSupabase({ data: [], error: null });
    expect(await createSupabaseActionLog(client).settle("a1", { status: "rejected", result: {}, confirmedBy: "u2" })).toBeNull();
  });

  it("throws on database errors", async () => {
    const { client } = fakeSupabase({ data: null, error: { code: "42501", message: "denied" } });
    await expect(createSupabaseActionLog(client).get("a1")).rejects.toThrow("denied");
    await expect(createSupabaseActionLog(client).settle("a1", { status: "failed", result: {}, confirmedBy: "u" })).rejects.toThrow("denied");
  });
});
