import { describe, expect, it, vi } from "vitest";

import type { CheckInInput } from "../domain/check-in";
import type { CheckInRepository } from "./ports";
import { readCheckIn, saveCheckIn } from "./check-in";

const ENROLLMENT = { id: "e-1", programId: "p-1", programTitle: "Guía", startsOn: "2026-12-01", blockCount: 12, weeksPerBlock: 4, position: { blockPosition: 1, weekInBlock: 1 } };
const DAYS = [
  { id: "d-1", dayIndex: 1, title: "Pierna", video: null },
  { id: "d-2", dayIndex: 2, title: "Torso", video: null },
];
const ANSWER: CheckInInput = { fatigue: 7, progressed: true, pain: true, painZones: ["Rodilla"], notes: null };
const VIDEO = { provider: "bunny" as const, providerId: "g-1", libraryId: null, title: "Rodilla suave" };

function repository(overrides: Partial<CheckInRepository> = {}): CheckInRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    block: vi.fn(async () => ({ id: "b-1", title: "Bloque 1" })),
    routinesForBlock: vi.fn(async () => [{ environment: "home" as const, templateId: "t-1", title: "Casa", weekOffset: 0 }]),
    days: vi.fn(async () => DAYS),
    completedDays: vi.fn(async () => [1]),
    existing: vi.fn(async () => null),
    save: vi.fn(async () => undefined),
    libraryItems: vi.fn(async () => [{ bodyZones: ["Rodilla"], video: VIDEO }]),
    ...overrides,
  };
}

describe("readCheckIn", () => {
  it("has nothing without an active enrollment or a position", async () => {
    expect(await readCheckIn(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u", today: "2026-12-03" })).toEqual({ status: "none" });
    expect(await readCheckIn(repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: null })) }), { userId: "u", today: "2026-12-03" })).toEqual({ status: "none" });
  });

  it("does not prompt mid-week with sessions pending", async () => {
    const result = await readCheckIn(repository(), { userId: "u", today: "2026-12-03" });
    expect(result).toMatchObject({ status: "ready", blockPosition: 1, week: 1, scopes: ["week"], prompt: false, existing: null, suggested: null });
  });

  it("prompts when every day of the week is completed", async () => {
    const result = await readCheckIn(repository({ completedDays: vi.fn(async () => [1, 2]) }), { userId: "u", today: "2026-12-03" });
    expect(result).toMatchObject({ prompt: true });
  });

  it("counts the week completed with the days of every version (odd/tasks/e14-wix-parity.md S1)", async () => {
    const twoVersions = {
      routinesForBlock: vi.fn(async () => [
        { environment: "gym" as const, templateId: "t-gym", title: "Máquinas", weekOffset: 0 },
        { environment: "home" as const, templateId: "t-home", title: "Casa", weekOffset: 0 },
      ]),
      days: vi.fn(async (templateId: string) => (templateId === "t-gym" ? [DAYS[0]!] : [DAYS[0]!, { id: "d-3", dayIndex: 3, title: "Pilates", video: null }])),
    };
    const pending = await readCheckIn(repository({ ...twoVersions, completedDays: vi.fn(async () => [1]) }), { userId: "u", today: "2026-12-03" });
    expect(pending).toMatchObject({ status: "ready", prompt: false });
    const done = await readCheckIn(repository({ ...twoVersions, completedDays: vi.fn(async () => [1, 3]) }), { userId: "u", today: "2026-12-03" });
    expect(done).toMatchObject({ prompt: true });
  });

  it("never prompts because of a calendar day (odd/tasks/e21-week-by-completion.md S6)", async () => {
    const result = await readCheckIn(repository(), { userId: "u", today: "2026-12-07" });
    expect(result).toMatchObject({ prompt: false });
  });

  it("does not prompt once answered, and suggests the library video for her pain zones", async () => {
    const result = await readCheckIn(repository({ completedDays: vi.fn(async () => [1, 2]), existing: vi.fn(async () => ANSWER) }), { userId: "u", today: "2026-12-03" });
    expect(result).toMatchObject({ prompt: false, existing: ANSWER, suggested: VIDEO });
  });

  it("closes the month at week 4 and still works without a published routine", async () => {
    const week4 = await readCheckIn(repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 1, weekInBlock: 4 } })) }), { userId: "u", today: "2026-12-03" });
    expect(week4).toMatchObject({ week: 4, scopes: ["week", "month"] });
    const noRoutine = await readCheckIn(repository({ routinesForBlock: vi.fn(async () => []) }), { userId: "u", today: "2026-12-03" });
    expect(noRoutine).toMatchObject({ status: "ready", prompt: false });
  });
});

describe("saveCheckIn", () => {
  const raw = { fatigue: "7", progressed: "yes", pain: "yes", painZones: ["Rodilla"], notes: "" };

  it("saves the weekly check-in of the week she is in", async () => {
    const repo = repository();
    expect(await saveCheckIn(repo, { userId: "u", today: "2026-12-03", raw })).toEqual({ status: "saved" });
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(repo.save).toHaveBeenCalledWith({ userId: "u", enrollmentId: "e-1", scope: "week", blockPosition: 1, week: 1 }, ANSWER);
  });

  it("saves the monthly close with the same answers at week 4", async () => {
    const repo = repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 1, weekInBlock: 4 } })) });
    await saveCheckIn(repo, { userId: "u", today: "2026-12-03", raw });
    expect(vi.mocked(repo.save).mock.calls.map(([key]) => [key.scope, key.week])).toEqual([["week", 4], ["month", 4]]);
  });

  it("returns the field errors and saves nothing when the form is incomplete", async () => {
    const repo = repository();
    const outcome = await saveCheckIn(repo, { userId: "u", today: "2026-12-03", raw: { ...raw, painZones: [] } });
    expect(outcome).toEqual({ status: "invalid", errors: { painZones: "Elige al menos una zona con dolor." } });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("reports when she has no active week and when storage refuses", async () => {
    expect(await saveCheckIn(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u", today: "2026-12-03", raw })).toEqual({ status: "unavailable" });
    const failing = repository({ save: vi.fn(async () => { throw new Error("denied"); }) });
    expect(await saveCheckIn(failing, { userId: "u", today: "2026-12-03", raw })).toEqual({ status: "error" });
  });
});
