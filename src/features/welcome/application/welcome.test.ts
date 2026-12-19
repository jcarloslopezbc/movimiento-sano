import { describe, expect, it, vi } from "vitest";

import type { WelcomeRepository } from "./ports";
import { addEquipment, markWelcomeSeen, readWelcome, saveWelcomeText } from "./welcome";

const ENROLLMENT = { id: "e-1", programId: "p-1", programTitle: "Mujer Fuerte", startsOn: "2026-12-01", blockCount: 12, weeksPerBlock: 4, position: { blockPosition: 1, weekInBlock: 1 } };

function repository(overrides: Partial<WelcomeRepository> = {}): WelcomeRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    welcome: vi.fn(async () => ({ welcomeMd: "¡Hola!", video: null, equipment: [{ id: "q-1", name: "Aro de pilates", url: "https://amzn.to/x" }], updatedAt: null })),
    seenAt: vi.fn(async () => null),
    markSeen: vi.fn(async () => undefined),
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
      updatedAt: null,
      status: "new",
    });
    expect(repo.activeEnrollment).toHaveBeenCalledWith("u-1", "2026-12-08");
    expect(repo.welcome).toHaveBeenCalledWith("p-1");
    expect(repo.seenAt).toHaveBeenCalledWith("u-1", "p-1");
  });

  // odd/tasks/e23-welcome-unread.md S2, S4.
  it("says whether she opened it since its last change", async () => {
    const seen = repository({ seenAt: vi.fn(async () => "2026-12-08T10:00:00+00:00") });
    expect((await readWelcome(seen, { userId: "u-1", today: "2026-12-08" }))?.status).toBe("seen");
    const updated = repository({
      seenAt: vi.fn(async () => "2026-12-08T10:00:00+00:00"),
      welcome: vi.fn(async () => ({ welcomeMd: "¡Hola!", video: null, equipment: [], updatedAt: "2026-12-08T11:00:00+00:00" })),
    });
    expect((await readWelcome(updated, { userId: "u-1", today: "2026-12-08" }))?.status).toBe("updated");
  });

  it("has nothing without an enrollment or when the program has no welcome", async () => {
    expect(await readWelcome(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-08" })).toBeNull();
    expect(await readWelcome(repository({ welcome: vi.fn(async () => ({ welcomeMd: null, video: null, equipment: [], updatedAt: null })) }), { userId: "u-1", today: "2026-12-08" })).toBeNull();
  });
});

// odd/tasks/e23-welcome-unread.md S2, S3: opening the welcome records it for the program she is
// enrolled in today, never one the client names.
describe("markWelcomeSeen", () => {
  it("records the read for her current program", async () => {
    const repo = repository();
    await markWelcomeSeen(repo, { userId: "u-1", today: "2026-12-08" });
    expect(repo.markSeen).toHaveBeenCalledWith("u-1", "p-1");
  });

  it("records nothing without an enrollment", async () => {
    const repo = repository({ activeEnrollment: vi.fn(async () => null) });
    await markWelcomeSeen(repo, { userId: "u-1", today: "2026-12-08" });
    expect(repo.markSeen).not.toHaveBeenCalled();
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
