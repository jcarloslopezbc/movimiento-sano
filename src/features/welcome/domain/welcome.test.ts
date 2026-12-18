import { describe, expect, it } from "vitest";

import { hasWelcome, parseEquipment, parseWelcomeText, welcomeStatus } from "./welcome";

// odd/tasks/e14-wix-parity.md S2.
describe("parseEquipment", () => {
  it("keeps a trimmed name and an https link, or no link", () => {
    expect(parseEquipment({ name: "  Aro de pilates ", url: " https://amzn.to/40mD3wv " })).toEqual({ status: "ok", value: { name: "Aro de pilates", url: "https://amzn.to/40mD3wv" } });
    expect(parseEquipment({ name: "Ligas de tela", url: "" })).toEqual({ status: "ok", value: { name: "Ligas de tela", url: null } });
  });

  it("refuses a blank or long name and a link that is not https", () => {
    expect(parseEquipment({ name: " ", url: "" })).toEqual({ status: "invalid", errors: { name: true } });
    expect(parseEquipment({ name: "x".repeat(81), url: "" })).toEqual({ status: "invalid", errors: { name: true } });
    expect(parseEquipment({ name: "Ligas", url: "http://amzn.to/x" })).toEqual({ status: "invalid", errors: { url: true } });
    expect(parseEquipment({ name: "Ligas", url: "javascript:alert(1)" })).toEqual({ status: "invalid", errors: { url: true } });
    expect(parseEquipment({ name: "Ligas", url: "https://amzn.to/a b" })).toEqual({ status: "invalid", errors: { url: true } });
  });
});

describe("parseWelcomeText", () => {
  it("trims it, leaves it empty when blank and refuses more than 4000 characters", () => {
    expect(parseWelcomeText("  ¡Hola!  ")).toBe("¡Hola!");
    expect(parseWelcomeText("   ")).toBeNull();
    expect(parseWelcomeText("x".repeat(4001))).toBeUndefined();
  });
});

describe("hasWelcome", () => {
  it("is true with a text, a video or equipment", () => {
    expect(hasWelcome({ welcomeMd: null, video: null, equipment: [] })).toBe(false);
    expect(hasWelcome({ welcomeMd: "Hola", video: null, equipment: [] })).toBe(true);
    expect(hasWelcome({ welcomeMd: null, video: { title: "Intro" }, equipment: [] })).toBe(true);
    expect(hasWelcome({ welcomeMd: null, video: null, equipment: [{ name: "Aro", url: null }] })).toBe(true);
  });
});

// odd/tasks/e23-welcome-unread.md S1, S2, S4: Today highlights the welcome until she opens it, and
// again when it changed after she last opened it.
describe("welcomeStatus", () => {
  it("is new while she never opened it", () => {
    expect(welcomeStatus({ updatedAt: null, seenAt: null })).toBe("new");
    expect(welcomeStatus({ updatedAt: "2026-12-18T10:00:00Z", seenAt: null })).toBe("new");
  });

  it("is seen once she opened it after its last change", () => {
    expect(welcomeStatus({ updatedAt: null, seenAt: "2026-12-18T10:00:00Z" })).toBe("seen");
    expect(welcomeStatus({ updatedAt: "2026-12-18T10:00:00Z", seenAt: "2026-12-18T11:00:00Z" })).toBe("seen");
    expect(welcomeStatus({ updatedAt: "2026-12-18T10:00:00Z", seenAt: "2026-12-18T10:00:00Z" })).toBe("seen");
  });

  it("is updated when it changed after she opened it", () => {
    expect(welcomeStatus({ updatedAt: "2026-12-18T12:00:00Z", seenAt: "2026-12-18T11:00:00Z" })).toBe("updated");
    expect(welcomeStatus({ updatedAt: "2026-12-18T12:00:00.000001+00:00", seenAt: "2026-12-18T12:00:00+00:00" })).toBe("updated");
  });
});
