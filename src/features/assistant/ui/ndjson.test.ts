import { describe, expect, it } from "vitest";

import { createNdjsonParser } from "./ndjson";

describe("createNdjsonParser", () => {
  it("emits complete lines, joins a line split across chunks and flushes the tail", () => {
    const seen: unknown[] = [];
    const parser = createNdjsonParser((event) => seen.push(event));
    parser.push('{"type":"conversation","id":"c1"}\n{"type":"re');
    parser.push('ply","text":"hola"}\n{"type":"tool","name":"x","status":"ok"}');
    expect(seen).toEqual([
      { type: "conversation", id: "c1" },
      { type: "reply", text: "hola" },
    ]);
    parser.end();
    expect(seen).toHaveLength(3);
  });

  it("skips malformed lines", () => {
    const seen: unknown[] = [];
    const parser = createNdjsonParser((event) => seen.push(event));
    parser.push('nope\n{"type":"reply","text":"ok"}\n');
    expect(seen).toEqual([{ type: "reply", text: "ok" }]);
  });
});
