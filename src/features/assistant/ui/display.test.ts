import { describe, expect, it } from "vitest";

import type { ChatMessage } from "../application/ports";
import { stepLabel, toDisplayItems } from "./display";

describe("toDisplayItems", () => {
  it("shows bubbles and a muted step per tool call, never tool results", () => {
    const messages: ChatMessage[] = [
      { role: "user", content: "lista programas" },
      { role: "assistant", content: null, toolCalls: [{ id: "1", name: "list_programs", arguments: "{}" }] },
      { role: "tool", toolCallId: "1", content: "[]" },
      { role: "assistant", content: "Tienes 2 programas." },
    ];
    expect(toDisplayItems(messages)).toEqual([
      { kind: "user", text: "lista programas" },
      { kind: "step", label: "Consultó programas" },
      { kind: "assistant", text: "Tienes 2 programas." },
    ]);
  });

  it("falls back to a generic label for unknown tools", () => {
    expect(stepLabel("create_day")).toBe("Creó un borrador");
    expect(stepLabel("mystery")).toBe("Usó una herramienta");
  });
});
