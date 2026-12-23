import { describe, expect, it } from "vitest";

import {
  enableCopy,
  enableNoticesState,
  promptOnToday,
  type EnableAudience,
  type EnableNoticesInput,
} from "./enable-state";

// What the activation card shows (push-notifications S5): iOS pushes only in the installed PWA,
// a denied permission explains how to re-enable, and an already subscribed device shows the
// test-notice button.
function input(overrides: Partial<EnableNoticesInput> = {}): EnableNoticesInput {
  return {
    supported: true,
    platform: "android",
    installed: false,
    permission: "default",
    subscribed: false,
    ...overrides,
  };
}

describe("enableNoticesState", () => {
  it("sends iPhone browsers to the install guide before anything else", () => {
    // In-browser iOS often has no Notification API at all: the guide is still the answer.
    expect(enableNoticesState(input({ platform: "ios", installed: false, supported: false }))).toBe("needs-install");
    expect(enableNoticesState(input({ platform: "ios", installed: false, permission: "denied" }))).toBe("needs-install");
  });

  it("treats an installed iPhone like any other device", () => {
    expect(enableNoticesState(input({ platform: "ios", installed: true, permission: "default" }))).toBe("idle");
  });

  it("reports an unsupported browser", () => {
    expect(enableNoticesState(input({ supported: false, platform: "other" }))).toBe("unsupported");
  });

  it("explains a denied permission instead of asking again", () => {
    expect(enableNoticesState(input({ permission: "denied" }))).toBe("denied");
  });

  it("shows the active state for a subscribed device", () => {
    expect(enableNoticesState(input({ permission: "granted", subscribed: true }))).toBe("active");
  });

  it("offers the activation button otherwise", () => {
    expect(enableNoticesState(input())).toBe("idle");
    expect(enableNoticesState(input({ permission: "granted", subscribed: false }))).toBe("idle");
  });
});

// The wording per audience (push-notifications T11, T3 R3-005): students read "tu teléfono",
// staff read device wording and what their notices actually carry. The student copy is asserted
// byte for byte by the e2e (e2e/notifications.spec.ts), so it must never drift.
describe("enableCopy", () => {
  it("keeps the student copy byte-identical", () => {
    expect(enableCopy("student")).toEqual({
      heading: "Avisos en tu teléfono",
      unavailableBody:
        "Los avisos a tu teléfono todavía no están disponibles. Puedes revisar todo en la bandeja de Avisos.",
      activateBody:
        "Te avisamos cuando tengas algo pendiente en tu programa. Es tu decisión: aquí puedes activarlos o apagarlos cuando quieras.",
      activeBody: "Avisos activados en este teléfono. Si dejas de llegar, actívalos de nuevo aquí.",
      testButton: "Enviar aviso de prueba",
    });
  });

  it("defaults to the student copy", () => {
    expect(enableCopy()).toEqual(enableCopy("student"));
  });

  it("tones the card for the staff panel: this device, staff facts", () => {
    expect(enableCopy("staff")).toEqual({
      heading: "Avisos en este dispositivo",
      unavailableBody:
        "Los avisos en este dispositivo todavía no están disponibles. Puedes revisar todo en la bandeja de Avisos.",
      activateBody: "Te avisamos de ventas, transferencias por validar y revisiones.",
      activeBody: "Avisos activados en este dispositivo. Si dejan de llegar, actívalos de nuevo aquí.",
      testButton: "Enviar aviso de prueba",
    });
  });

  it("only knows the two audiences", () => {
    const audiences: EnableAudience[] = ["student", "staff"];
    for (const audience of audiences) expect(enableCopy(audience).heading).toBeTypeOf("string");
  });
});

// Today only carries the card while there is something to do there (push-notifications T10, L9):
// once granted the answer is the Avisos section in Cuenta, not an empty block on her home.
describe("promptOnToday", () => {
  it("asks on Today only while the device can still be activated", () => {
    expect(promptOnToday("idle")).toBe(true);
  });

  it("stays quiet once granted, denied, unsupported or before the install", () => {
    expect(promptOnToday("active")).toBe(false);
    expect(promptOnToday("denied")).toBe(false);
    expect(promptOnToday("unsupported")).toBe(false);
    expect(promptOnToday("needs-install")).toBe(false);
  });
});
