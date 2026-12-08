import { describe, expect, it } from "vitest";

import { parseSupportEmail, parseWhatsappNumber, whatsappLink } from "./support-contact";

describe("parseWhatsappNumber", () => {
  it("keeps only the digits of an international number", () => {
    expect(parseWhatsappNumber("+52 1 55 1234-5678")).toEqual({ ok: true, value: "5215512345678" });
    expect(parseWhatsappNumber("(52) 55 1234 5678")).toEqual({ ok: true, value: "525512345678" });
  });

  it("treats a blank value as no number", () => {
    expect(parseWhatsappNumber("   ")).toEqual({ ok: true, value: null });
  });

  it("rejects too few or too many digits (E.164: 8 to 15) and letters", () => {
    expect(parseWhatsappNumber("12345")).toEqual({ ok: false });
    expect(parseWhatsappNumber("1".repeat(16))).toEqual({ ok: false });
    expect(parseWhatsappNumber("55 1234 abcd")).toEqual({ ok: false });
  });
});

describe("whatsappLink", () => {
  it("builds the wa.me link from the stored digits", () => {
    expect(whatsappLink("5215512345678")).toBe("https://wa.me/5215512345678");
  });

  it("has no link without a valid number", () => {
    expect(whatsappLink(null)).toBeNull();
    expect(whatsappLink("abc")).toBeNull();
  });
});

describe("parseSupportEmail", () => {
  it("trims and lowercases a valid email, blank is none", () => {
    expect(parseSupportEmail("  Soporte@MovimientoSano.mx ")).toEqual({ ok: true, value: "soporte@movimientosano.mx" });
    expect(parseSupportEmail("")).toEqual({ ok: true, value: null });
  });

  it("rejects an invalid email", () => {
    expect(parseSupportEmail("soporte@")).toEqual({ ok: false });
    // Characters that would add headers or parameters to the students' mailto: link.
    for (const raw of ["a@b.com?cc=x@y.com", "a@b.com&body=hola", "a@b.com,c@d.com", "a%40b@c.com", "a@b.com#x"]) {
      expect(parseSupportEmail(raw)).toEqual({ ok: false });
    }
  });
});
