import { describe, expect, it } from "vitest";

import { supportActions } from "./support-card";

describe("supportActions", () => {
  it("builds both links when both are configured", () => {
    expect(supportActions({ whatsappNumber: "5215512345678", email: "soporte@correo.com" })).toEqual({
      whatsappHref: "https://wa.me/5215512345678",
      emailHref: "mailto:soporte@correo.com",
    });
  });

  it("keeps only the configured one", () => {
    expect(supportActions({ whatsappNumber: "5215512345678", email: null })).toEqual({
      whatsappHref: "https://wa.me/5215512345678",
      emailHref: null,
    });
    expect(supportActions({ whatsappNumber: null, email: "soporte@correo.com" })).toEqual({
      whatsappHref: null,
      emailHref: "mailto:soporte@correo.com",
    });
  });

  it("is null (card hidden) when neither is configured", () => {
    expect(supportActions({ whatsappNumber: null, email: null })).toBeNull();
  });
});
