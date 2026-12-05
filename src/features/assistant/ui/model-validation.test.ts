import { describe, expect, it } from "vitest";

import { parseAssistantModel } from "./model-validation";

describe("parseAssistantModel", () => {
  it("accepts vendor/model with and without a variant, trimmed", () => {
    expect(parseAssistantModel("  nvidia/nemotron-3-ultra-550b-a55b:free ")).toEqual({ ok: true, value: "nvidia/nemotron-3-ultra-550b-a55b:free" });
    expect(parseAssistantModel("anthropic/claude-sonnet-4.5")).toEqual({ ok: true, value: "anthropic/claude-sonnet-4.5" });
  });

  it("rejects empty, malformed and oversized ids", () => {
    expect(parseAssistantModel("   ").ok).toBe(false);
    expect(parseAssistantModel("sin-proveedor").ok).toBe(false);
    expect(parseAssistantModel("a/b c").ok).toBe(false);
    expect(parseAssistantModel(`a/${"x".repeat(200)}`).ok).toBe(false);
  });
});
