import { describe, expect, it } from "vitest";

import { DEFAULT_ASSISTANT_MODEL } from "../application/ports";
import { createSupabaseAssistantSettings } from "./supabase-assistant-settings";
import { fakeSupabase } from "./supabase-fake";

describe("createSupabaseAssistantSettings", () => {
  it("reads the stored model", async () => {
    const { client } = fakeSupabase({ data: { model: "anthropic/claude-sonnet-4.5" }, error: null });
    expect(await createSupabaseAssistantSettings(client).model()).toBe("anthropic/claude-sonnet-4.5");
  });

  it("falls back to the default model when no row is visible", async () => {
    const { client } = fakeSupabase({ data: null, error: null });
    expect(await createSupabaseAssistantSettings(client).model()).toBe(DEFAULT_ASSISTANT_MODEL);
  });

  it("updates the trimmed model on the single row", async () => {
    const { client, calls } = fakeSupabase({ data: [{ id: true }], error: null });
    await createSupabaseAssistantSettings(client).setModel("  openai/gpt-5  ");
    expect(calls.find((c) => c.method === "update")?.args[0]).toEqual({ model: "openai/gpt-5" });
    expect(calls).toContainEqual({ method: "eq", args: ["id", true] });
  });

  it("refuses an empty model and a write the database hid", async () => {
    await expect(createSupabaseAssistantSettings(fakeSupabase({ data: [{ id: true }], error: null }).client).setModel("   ")).rejects.toThrow();
    await expect(createSupabaseAssistantSettings(fakeSupabase({ data: [], error: null }).client).setModel("x")).rejects.toThrow();
    await expect(
      createSupabaseAssistantSettings(fakeSupabase({ data: null, error: { code: "23514", message: "bad" } }).client).setModel("x"),
    ).rejects.toThrow("bad");
  });
});
