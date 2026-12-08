import { describe, expect, it } from "vitest";

import { parseEmail, parseLoginCode, parseNewPassword, safeNextPath } from "./credentials";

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

  it("returns a path the browser cannot resolve to another site", () => {
    for (const raw of ["/app", "/app/cuenta?tab=1", "/app/%2F%2Fevil.example", "/app#ejercicio"]) {
      const resolved = new URL(safeNextPath(raw), "https://app.example");
      expect(resolved.origin, raw).toBe("https://app.example");
    }
  });

  it.each([
    null,
    "",
    "app",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/app",
    "javascript:alert(1)",
    // Browsers drop tab, CR and LF while parsing, turning these into "//evil.example".
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "\t//evil.example",
    "/\t\\evil.example",
  ])("falls back to /app for %j", (raw) => {
    expect(safeNextPath(raw)).toBe("/app");
  });
});

describe("parseNewPassword", () => {
  it("accepts 8 to 72 characters, spaces included", () => {
    expect(parseNewPassword("mi clave segura")).toEqual({ ok: true, value: "mi clave segura" });
    expect(parseNewPassword("a".repeat(72))).toEqual({ ok: true, value: "a".repeat(72) });
  });

  it("rejects passwords shorter than 8 characters", () => {
    expect(parseNewPassword("1234567")).toEqual({ ok: false, reason: "too_short" });
  });

  it("counts characters, not UTF-16 units (an emoji is one character)", () => {
    expect(parseNewPassword("😀😀😀😀")).toEqual({ ok: false, reason: "too_short" });
    expect(parseNewPassword("😀😀😀😀😀😀😀😀")).toEqual({ ok: true, value: "😀😀😀😀😀😀😀😀" });
  });

  it("counts spaces inside a passphrase but not at its ends", () => {
    expect(parseNewPassword("a b c d e")).toEqual({ ok: true, value: "a b c d e" });
    expect(parseNewPassword("   abcdefg   ")).toEqual({ ok: false, reason: "too_short" });
  });

  it("rejects a password made only of spaces", () => {
    expect(parseNewPassword("          ")).toEqual({ ok: false, reason: "too_short" });
  });

  it("rejects passwords longer than 72 bytes (bcrypt limit)", () => {
    expect(parseNewPassword("a".repeat(73))).toEqual({ ok: false, reason: "too_long" });
    // 37 two-byte characters = 74 bytes.
    expect(parseNewPassword("ñ".repeat(37))).toEqual({ ok: false, reason: "too_long" });
  });
});

describe("parseDisplayName", () => {
  it("trims blanks, Unicode spaces included, and keeps up to 80 characters", async () => {
    const { parseDisplayName } = await import("./credentials");
    expect(parseDisplayName("  Ana López\u00a0")).toEqual({ ok: true, value: "Ana López" });
    expect(parseDisplayName("é".repeat(80))).toEqual({ ok: true, value: "é".repeat(80) });
  });

  it("rejects a blank or longer name", async () => {
    const { parseDisplayName } = await import("./credentials");
    expect(parseDisplayName(" \t ")).toEqual({ ok: false });
    expect(parseDisplayName("a".repeat(81))).toEqual({ ok: false });
    // Same blanks as normalize_display_name() in the database (NEL, zero-width space, BOM).
    expect(parseDisplayName("\u0085\u200b\ufeff")).toEqual({ ok: false });
  });
});
