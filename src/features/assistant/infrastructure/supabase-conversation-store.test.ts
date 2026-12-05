import { describe, expect, it } from "vitest";

import { createSupabaseConversationStore } from "./supabase-conversation-store";
import { fakeSupabase } from "./supabase-fake";

const ok = (data: unknown) => ({ data, error: null });

describe("createSupabaseConversationStore", () => {
  it("creates a conversation with a clamped title and maps the row", async () => {
    const { client, calls } = fakeSupabase(ok({ id: "c1", title: "t", updated_at: "2026-12-05T10:00:00Z" }));
    const created = await createSupabaseConversationStore(client).create({ ownerId: "u1", title: `  ${"x".repeat(200)} ` });
    expect(created).toEqual({ id: "c1", title: "t", updatedAt: "2026-12-05T10:00:00Z" });
    expect(calls.find((c) => c.method === "insert")?.args[0]).toEqual({ owner_id: "u1", title: "x".repeat(120) });
  });

  it("lists the owner's conversations, newest first", async () => {
    const { client, calls } = fakeSupabase(ok([{ id: "c1", title: "A", updated_at: "d" }]));
    expect(await createSupabaseConversationStore(client).list("u1")).toEqual([{ id: "c1", title: "A", updatedAt: "d" }]);
    expect(calls).toContainEqual({ method: "eq", args: ["owner_id", "u1"] });
    expect(calls).toContainEqual({ method: "order", args: ["updated_at", { ascending: false }] });
  });

  it("reads messages in transcript order as ChatMessages", async () => {
    const { client, calls } = fakeSupabase(ok([{ message: { role: "user", content: "hola" } }, { message: { role: "assistant", content: "hi" } }]));
    expect(await createSupabaseConversationStore(client).messages("c1")).toEqual([
      { role: "user", content: "hola" },
      { role: "assistant", content: "hi" },
    ]);
    expect(calls).toContainEqual({ method: "order", args: ["id", { ascending: true }] });
  });

  it("appends one row per message in one insert, and nothing for an empty batch", async () => {
    const { client, calls } = fakeSupabase(ok(null));
    const store = createSupabaseConversationStore(client);
    await store.append("c1", []);
    expect(calls).toEqual([]);
    await store.append("c1", [{ role: "user", content: "a" }, { role: "tool", toolCallId: "t", content: "b" }]);
    expect(calls.find((c) => c.method === "insert")?.args[0]).toEqual([
      { conversation_id: "c1", message: { role: "user", content: "a" } },
      { conversation_id: "c1", message: { role: "tool", toolCallId: "t", content: "b" } },
    ]);
  });

  it("throws when the database refuses", async () => {
    const { client } = fakeSupabase({ data: null, error: { code: "42501", message: "denied" } });
    await expect(createSupabaseConversationStore(client).append("c1", [{ role: "user", content: "a" }])).rejects.toThrow("denied");
    await expect(createSupabaseConversationStore(client).list("u1")).rejects.toThrow("denied");
  });
});
