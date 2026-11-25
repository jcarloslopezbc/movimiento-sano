import { describe, expect, it } from "vitest";

import { parseEmail, parseLoginCode, safeNextPath } from "./credentials";

describe("parseEmail", () => {
  it("trims and lowercases a valid email", () => {
    expect(parseEmail("  Laura.Vizcaya@Example.COM ")).toEqual({
      ok: true,
      value: "laura.vizcaya@example.com",
    });
  });

  it.each(["", "   ", "laura", "laura@", "@example.com", "laura@example", "la ura@example.com"])(
    "rejects %j",
    (raw) => {
      expect(parseEmail(raw)).toEqual({ ok: false });
    },
  );
});

describe("parseLoginCode", () => {
  it("accepts six digits and ignores spaces", () => {
    expect(parseLoginCode(" 123 456 ")).toEqual({ ok: true, value: "123456" });
  });

  it.each(["", "12345", "1234567", "12a456"])("rejects %j", (raw) => {
    expect(parseLoginCode(raw)).toEqual({ ok: false });
  });
});

describe("safeNextPath", () => {
  it("keeps an internal path with its query", () => {
    expect(safeNextPath("/app/cuenta?tab=1")).toBe("/app/cuenta?tab=1");
  });

  it.each([
    null,
    "",
    "app",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/app",
    "javascript:alert(1)",
  ])("falls back to /app for %j", (raw) => {
    expect(safeNextPath(raw)).toBe("/app");
  });
});
