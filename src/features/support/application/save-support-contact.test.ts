import { describe, expect, it, vi } from "vitest";

import type { SupportContact } from "../domain/support-contact";
import type { SupportContactWriter } from "./ports";
import { saveSupportContact } from "./save-support-contact";

function fakeWriter(result: "ok" | "failed" = "ok") {
  const write = vi.fn<(contact: SupportContact) => Promise<"ok" | "failed">>(async () => result);
  const writer: SupportContactWriter = { write };
  return { writer, write };
}

describe("saveSupportContact", () => {
  it("stores the digits of the number and the lowercased email", async () => {
    const { writer, write } = fakeWriter();
    const result = await saveSupportContact(writer, { whatsappNumber: "+52 1 55 1234 5678", email: "Soporte@Correo.com" });
    expect(result).toEqual({ status: "saved", contact: { whatsappNumber: "5215512345678", email: "soporte@correo.com" } });
    expect(write).toHaveBeenCalledWith({ whatsappNumber: "5215512345678", email: "soporte@correo.com" });
  });

  it("clears a value when it is blank", async () => {
    const { writer, write } = fakeWriter();
    const result = await saveSupportContact(writer, { whatsappNumber: "  ", email: "" });
    expect(result).toEqual({ status: "saved", contact: { whatsappNumber: null, email: null } });
    expect(write).toHaveBeenCalledWith({ whatsappNumber: null, email: null });
  });

  it("refuses an invalid number and saves nothing", async () => {
    const { writer, write } = fakeWriter();
    const result = await saveSupportContact(writer, { whatsappNumber: "12345", email: "a@b.co" });
    expect(result).toEqual({ status: "invalid", errors: { whatsappNumber: "invalid" } });
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses an invalid email and saves nothing", async () => {
    const { writer, write } = fakeWriter();
    const result = await saveSupportContact(writer, { whatsappNumber: "", email: "not-an-email" });
    expect(result).toEqual({ status: "invalid", errors: { email: "invalid" } });
    expect(write).not.toHaveBeenCalled();
  });

  it("reports a failed write", async () => {
    const { writer } = fakeWriter("failed");
    expect(await saveSupportContact(writer, { whatsappNumber: "", email: "" })).toEqual({ status: "unavailable" });
  });
});
