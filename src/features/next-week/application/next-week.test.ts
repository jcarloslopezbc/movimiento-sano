import { describe, expect, it, vi } from "vitest";

import type { CheckInRepository } from "@/features/check-ins/application/ports";

import { advanceToNextWeek, type NextWeekRepository, readNextWeek } from "./next-week";

// odd/tasks/e21-week-by-completion.md S3-S6.
const ENROLLMENT = { id: "e-1", programId: "p-1", programTitle: "Guía", startsOn: "2026-12-01", blockCount: 12, weeksPerBlock: 4, position: { blockPosition: 1, weekInBlock: 2 } };
const DAY = (dayIndex: number) => ({ id: `d-${dayIndex}`, dayIndex, title: `Día ${dayIndex}`, video: null });
const ANSWERS = { fatigue: "6", progressed: "yes", pain: "no", painZones: [], notes: "" };

function weeks(overrides: Partial<NextWeekRepository> = {}): NextWeekRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    profile: vi.fn(async () => ({ environment: "home" as const, level: "basic" as const })),
    block: vi.fn(async () => ({ id: "b-1", title: "Bloque 1" })),
    routinesForBlock: vi.fn(async () => [{ environment: "home" as const, templateId: "t-1", title: "Casa", weekOffset: 0 }]),
    days: vi.fn(async () => [DAY(1), DAY(2), DAY(3)]),
    completedDays: vi.fn(async () => [1, 2, 3]),
    purchasedBlocks: vi.fn(async () => [1, 2]),
    advanceWeek: vi.fn(async () => ({ position: { blockPosition: 1, weekInBlock: 3 }, moved: true })),
    ...overrides,
  };
}

function checkIns(overrides: Partial<CheckInRepository> = {}): CheckInRepository {
  return {
    ...weeks(),
    existing: vi.fn(async () => null),
    save: vi.fn(async () => undefined),
    libraryItems: vi.fn(async () => []),
    ...overrides,
  } as CheckInRepository;
}

const REQUEST = { userId: "u-1", today: "2026-12-10" };

describe("readNextWeek", () => {
  it("is nothing without an enrollment or a position", async () => {
    expect(await readNextWeek(weeks({ activeEnrollment: vi.fn(async () => null) }), REQUEST)).toEqual({ status: "none" });
    expect(await readNextWeek(weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: null })) }), REQUEST)).toEqual({ status: "none" });
  });

  it("says where she goes and that no day is missing when she completed them all", async () => {
    expect(await readNextWeek(weeks(), REQUEST)).toEqual({
      status: "ready",
      from: { blockPosition: 1, weekInBlock: 2 },
      to: { blockPosition: 1, weekInBlock: 3 },
      missingDays: [],
    });
  });

  it("lists the days she did not complete in any version", async () => {
    const repo = weeks({ completedDays: vi.fn(async () => [2]) });
    expect(await readNextWeek(repo, REQUEST)).toMatchObject({ missingDays: [1, 3] });
  });

  it("has nowhere to go after week 4 of her last bought block", async () => {
    const repo = weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 2, weekInBlock: 4 } })) });
    expect(await readNextWeek(repo, REQUEST)).toMatchObject({ to: null });
  });

  // odd/tasks/e24-block-length.md S2: an 8-week program goes 4 -> 5, and 8 -> next block.
  it("goes from week 4 to week 5 in an 8-week program and leaves the block after week 8", async () => {
    const at = (weekInBlock: number) => weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, weeksPerBlock: 8, position: { blockPosition: 1, weekInBlock } })) });
    expect(await readNextWeek(at(4), REQUEST)).toMatchObject({ to: { blockPosition: 1, weekInBlock: 5 } });
    expect(await readNextWeek(at(8), REQUEST)).toMatchObject({ to: { blockPosition: 2, weekInBlock: 1 } });
  });
});

describe("advanceToNextWeek", () => {
  const from = { blockPosition: 1, weekInBlock: 2 };

  it("moves her with the missing days counted on the server and her trimmed reason", async () => {
    const repo = weeks({ completedDays: vi.fn(async () => [1]) });
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns() }, { ...REQUEST, from, reason: "  Me enfermé  ", checkIn: null });
    expect(outcome).toEqual({ status: "advanced", to: { blockPosition: 1, weekInBlock: 3 } });
    expect(repo.advanceWeek).toHaveBeenCalledWith({ programId: "p-1", from, missingDays: [2, 3], reason: "Me enfermé" });
  });

  it("sends no reason when she leaves it blank, and no days when she completed the week", async () => {
    const repo = weeks();
    await advanceToNextWeek({ weeks: repo, checkIns: checkIns() }, { ...REQUEST, from, reason: "   ", checkIn: null });
    expect(repo.advanceWeek).toHaveBeenCalledWith({ programId: "p-1", from, missingDays: [], reason: null });
  });

  it("saves the check-in of the week she is leaving before moving her", async () => {
    const order: string[] = [];
    const repo = weeks({ advanceWeek: vi.fn(async () => (order.push("advance"), { position: { blockPosition: 1, weekInBlock: 3 }, moved: true })) });
    const answers = checkIns({ save: vi.fn(async () => void order.push("check-in")) });
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: answers }, { ...REQUEST, from, reason: null, checkIn: ANSWERS });
    expect(outcome).toMatchObject({ status: "advanced" });
    expect(answers.save).toHaveBeenCalledWith(expect.objectContaining({ blockPosition: 1, week: 2, scope: "week" }), expect.anything());
    expect(order).toEqual(["check-in", "advance"]);
  });

  it("keeps her on the week and returns the errors when the check-in is incomplete", async () => {
    const repo = weeks();
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns() }, { ...REQUEST, from, reason: null, checkIn: { ...ANSWERS, fatigue: "" } });
    expect(outcome).toMatchObject({ status: "invalid", errors: { fatigue: expect.any(String) } });
    expect(repo.advanceWeek).not.toHaveBeenCalled();
  });

  it("does not move her when the check-in cannot be saved", async () => {
    const repo = weeks();
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns({ save: vi.fn(async () => Promise.reject(new Error("down"))) }) }, { ...REQUEST, from, reason: null, checkIn: ANSWERS });
    expect(outcome).toEqual({ status: "error" });
    expect(repo.advanceWeek).not.toHaveBeenCalled();
  });

  it("changes nothing when she already left that week (another tab)", async () => {
    const repo = weeks();
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns() }, { ...REQUEST, from: { blockPosition: 1, weekInBlock: 1 }, reason: null, checkIn: ANSWERS });
    expect(outcome).toEqual({ status: "moved_on" });
    expect(repo.advanceWeek).not.toHaveBeenCalled();
  });

  it("says she stays when week 4 has no bought block after it", async () => {
    const repo = weeks({
      activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 2, weekInBlock: 4 } })),
      advanceWeek: vi.fn(async () => ({ position: { blockPosition: 2, weekInBlock: 4 }, moved: false })),
    });
    const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns() }, { ...REQUEST, from: { blockPosition: 2, weekInBlock: 4 }, reason: null, checkIn: null });
    expect(outcome).toEqual({ status: "stayed" });
    expect(repo.advanceWeek).not.toHaveBeenCalled();
  });

  // odd/tasks/e27-strength-launch.md S7: the last week of what she bought finishes a program sold by progress.
  describe("the last week of a program sold by progress", () => {
    const last = { blockPosition: 2, weekInBlock: 4 };
    const byProgress = (overrides: Partial<NextWeekRepository> = {}) =>
      weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, byProgress: true, position: last })), advanceWeek: vi.fn(async () => ({ position: last, moved: false })), ...overrides });

    it("finishes: the check-in is saved first, then the database closes the enrollment", async () => {
      const repo = byProgress();
      const saved = checkIns();
      const outcome = await advanceToNextWeek({ weeks: repo, checkIns: saved }, { ...REQUEST, from: last, reason: "gracias", checkIn: ANSWERS });
      expect(outcome).toEqual({ status: "finished" });
      expect(saved.save).toHaveBeenCalledTimes(1);
      expect(repo.advanceWeek).toHaveBeenCalledWith({ programId: "p-1", from: last, missingDays: [], reason: "gracias" });
    });

    it("does not finish when the check-in cannot be saved", async () => {
      const repo = byProgress();
      const outcome = await advanceToNextWeek({ weeks: repo, checkIns: checkIns({ save: vi.fn(async () => Promise.reject(new Error("down"))) }) }, { ...REQUEST, from: last, reason: null, checkIn: ANSWERS });
      expect(outcome.status).not.toBe("finished");
      expect(repo.advanceWeek).not.toHaveBeenCalled();
    });

    it("is offered by the screen only there, and not once the enrollment is finished or in a program sold by months", async () => {
      expect(await readNextWeek(byProgress(), REQUEST)).toMatchObject({ to: null, finishes: true });
      const finished = weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, byProgress: true, finished: true, position: last })) });
      expect(await readNextWeek(finished, REQUEST)).not.toHaveProperty("finishes");
      const months = weeks({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: last })) });
      expect(await readNextWeek(months, REQUEST)).not.toHaveProperty("finishes");
    });

    it("lets her stay when the week she moves from is not the last one, as before", async () => {
      const repo = byProgress({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, byProgress: true, position: { blockPosition: 2, weekInBlock: 3 } })) });
      expect(await readNextWeek(repo, REQUEST)).not.toHaveProperty("finishes");
    });
  });

  it("is unavailable without an enrollment, and an error when the move fails", async () => {
    expect(await advanceToNextWeek({ weeks: weeks({ activeEnrollment: vi.fn(async () => null) }), checkIns: checkIns() }, { ...REQUEST, from, reason: null, checkIn: null })).toEqual({ status: "unavailable" });
    const failing = weeks({ advanceWeek: vi.fn(async () => Promise.reject(new Error("down"))) });
    expect(await advanceToNextWeek({ weeks: failing, checkIns: checkIns() }, { ...REQUEST, from, reason: null, checkIn: null })).toEqual({ status: "error" });
  });
});
