import { describe, expect, it, vi } from "vitest";

import type { WelcomeRepository } from "./ports";
import { addEquipment, readWelcome, saveWelcomeText } from "./welcome";

const ENROLLMENT = { id: "e-1", programId: "p-1", programTitle: "Mujer Fuerte", startsOn: "2026-12-01", unlockOffset: 0, blockFrom: null, blockTo: null, blockCount: 12 };

function repository(overrides: Partial<WelcomeRepository> = {}): WelcomeRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    welcome: vi.fn(async () => ({ welcomeMd: "¡Hola!", video: null, equipment: [{ id: "q-1", name: "Aro de pilates", url: "https://amzn.to/x" }] })),
    setWelcomeText: vi.fn(async () => undefined),
    addEquipment: vi.fn(async () => undefined),
    updateEquipment: vi.fn(async () => undefined),
    deleteEquipment: vi.fn(async () => undefined),
    ...overrides,
  };
}

// odd/tasks/e14-wix-parity.md S2.
describe("readWelcome", () => {
  it("returns the welcome of the program she is enrolled in", async () => {
    const repo = repository();
    expect(await readWelcome(repo, { userId: "u-1", today: "2026-12-08" })).toEqual({
      programTitle: "Mujer Fuerte",
      welcomeMd: "¡Hola!",
      video: null,
      equipment: [{ id: "q-1", name: "Aro de pilates", url: "https://amzn.to/x" }],
    });
    expect(repo.activeEnrollment).toHaveBeenCalledWith("u-1", "2026-12-08");
    expect(repo.welcome).toHaveBeenCalledWith("p-1");
  });

  it("has nothing without an enrollment or when the program has no welcome", async () => {
    expect(await readWelcome(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-08" })).toBeNull();
    expect(await readWelcome(repository({ welcome: vi.fn(async () => ({ welcomeMd: null, video: null, equipment: [] })) }), { userId: "u-1", today: "2026-12-08" })).toBeNull();
  });
});

describe("staff edits", () => {
  it("saves the welcome text, or refuses one too long", async () => {
    const repo = repository();
    expect(await saveWelcomeText(repo, { programId: "p-1", text: " Hola " })).toEqual({ status: "saved" });
    expect(repo.setWelcomeText).toHaveBeenCalledWith("p-1", "Hola");
    expect(await saveWelcomeText(repo, { programId: "p-1", text: "x".repeat(4001) })).toEqual({ status: "invalid", errors: { welcomeMd: true } });
  });

  it("adds equipment after validating it", async () => {
    const repo = repository();
    expect(await addEquipment(repo, { programId: "p-1", name: "Aro", url: "https://amzn.to/x" })).toEqual({ status: "saved" });
    expect(repo.addEquipment).toHaveBeenCalledWith("p-1", { name: "Aro", url: "https://amzn.to/x" });
    expect(await addEquipment(repo, { programId: "p-1", name: "Aro", url: "ftp://x" })).toEqual({ status: "invalid", errors: { url: true } });
    expect(repo.addEquipment).toHaveBeenCalledTimes(1);
  });

  it("reports storage failures", async () => {
    const repo = repository({ setWelcomeText: vi.fn(async () => { throw new Error("down"); }) });
    expect(await saveWelcomeText(repo, { programId: "p-1", text: "Hola" })).toEqual({ status: "unavailable" });
  });
});
