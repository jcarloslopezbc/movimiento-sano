import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment, DaySummary } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

const ENROLLMENT: ActiveEnrollment = {
  id: "e-1",
  programId: "p-1",
  programTitle: "Guía anual",
  startsOn: "2026-12-01",
  blockCount: 12,
  weeksPerBlock: 4,
  position: { blockPosition: 1, weekInBlock: 1 },
};
const DAYS: DaySummary[] = [
  { id: "d-1", dayIndex: 1, title: "Pierna", video: null },
  { id: "d-2", dayIndex: 2, title: "Torso", video: { provider: "bunny", providerId: "guid", libraryId: null, title: "Día 2" } },
];

const BLOCK = { id: "b-2", title: "Bloque 2" };
const RULE = {
  rpeMin: null,
  rpeMax: null,
  rirTarget: null,
  progressionRule: "single_variable",
  fatigueGate: null,
} as const;

function repository(overrides: Partial<WorkoutRepository> = {}): WorkoutRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    upcomingEnrollment: vi.fn(async () => null),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    block: vi.fn(async () => BLOCK),
    weekPublished: vi.fn(async () => true),
    unpublishedVersions: vi.fn(async () => []),
    blockProgression: vi.fn(async () => RULE),
    routinesForBlock: vi.fn(async () => [{ environment: "home" as const, templateId: "t-1", title: "Casa básico", weekOffset: 4 }]),
    days: vi.fn(async () => DAYS),
    exercises: vi.fn(async () => []),
    completedDays: vi.fn(async () => []),
    openSession: vi.fn(async () => null),
    createSession: vi.fn(async () => ({ id: "s-1", clientId: "c-s-1" })),
    loggedSets: vi.fn(async () => []),
    latestSetValues: vi.fn(async () => ({})),
    recentSessions: vi.fn(async () => ({})),
    latestWeeklyFatigue: vi.fn(async () => null),
    saveSet: vi.fn(async () => undefined),
    completeSession: vi.fn(async () => undefined),
    sessionDiary: vi.fn(async () => null),
    saveDiary: vi.fn(async () => undefined),
    purchasedBlocks: vi.fn(async () => []),
    advanceWeek: vi.fn(async () => ({ position: { blockPosition: 1, weekInBlock: 1 }, moved: false })),
    ...overrides,
  };
}

describe("readToday", () => {
  it("resolves her block from her stored position, the routine of her environment and level, the routine week and the next day", async () => {
    const repo = repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 2, weekInBlock: 3 } })) });
    const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
    expect(today).toMatchObject({ status: "ready", blockPosition: 2, weekInBlock: 3, routineTitle: "Casa básico", nextDayIndex: 1, day: DAYS[0] });
    expect(repo.block).toHaveBeenCalledWith("p-1", 2);
    expect(repo.routinesForBlock).toHaveBeenCalledWith("b-2", "basic");
    expect(repo.days).toHaveBeenCalledWith("t-1", 7);
    expect(repo.exercises).toHaveBeenCalledWith("d-1");
  });

  it("opens the day she asks for, and skips completed days for the next one", async () => {
    expect(await readToday(repository(), { userId: "u-1", today: "2026-12-01", dayIndex: 2 })).toMatchObject({ day: DAYS[1], nextDayIndex: 1 });
  });

  it("skips the days she completed in this block week for the next one", async () => {
    const repo = repository({ completedDays: vi.fn(async () => [1]), activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 2, weekInBlock: 3 } })) });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ day: DAYS[1], nextDayIndex: 2, completedDays: [1] });
    expect(repo.completedDays).toHaveBeenCalledWith("e-1", 2, 3);
  });

  it("keeps the last day as the next one once the whole week is completed", async () => {
    const repo = repository({ completedDays: vi.fn(async () => [1, 2]) });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ status: "ready", day: DAYS[1], nextDayIndex: 2, completedDays: [1, 2] });
  });

  it("returns the sets logged in the day's open session and her latest values per exercise as prefill", async () => {
    const squat = { id: "de-1", exerciseId: "x-1" };
    const plank = { id: "de-2", exerciseId: "x-2" };
    const logged = { clientId: "c-1", dayExerciseId: "de-1", setIndex: 1, weightKg: 40, reps: 10, durationS: null, rpe: null };
    const earlier = { weightKg: 35, reps: 12, durationS: null, rpe: 7 };
    const repo = repository({
      exercises: vi.fn(async () => [squat, plank] as never),
      openSession: vi.fn(async () => ({ id: "s-9", clientId: "c-s-9" })),
      loggedSets: vi.fn(async () => [logged, { ...logged, dayExerciseId: "de-other", clientId: "c-2" }]),
      latestSetValues: vi.fn(async () => ({ "x-1": earlier })),
    });
    const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
    expect(today).toMatchObject({ session: { id: "s-9" } });
    if (today.status !== "ready") throw new Error("expected ready");
    expect(today.exercises[0]).toMatchObject({ loggedSets: [logged], prefill: earlier });
    expect(today.exercises[1]).toMatchObject({ loggedSets: [], prefill: null });
    expect(repo.openSession).toHaveBeenCalledWith({ enrollmentId: "e-1", dayId: "d-1", blockPosition: 1, week: 1 });
    expect(repo.loggedSets).toHaveBeenCalledWith("s-9");
    expect(repo.latestSetValues).toHaveBeenCalledWith(["x-1", "x-2"], "s-9");
  });

  // Access by progress (odd/tasks/e27-strength-launch.md S7): a finished enrollment is read-only.
  describe("a finished program", () => {
    const finishedEnrollment = { ...ENROLLMENT, finished: true, byProgress: true, blockCount: 6, position: { blockPosition: 1, weekInBlock: 4 } };

    it("still shows the routine of her last week, and says what she finished and that she can buy the next block", async () => {
      const repo = repository({ activeEnrollment: vi.fn(async () => finishedEnrollment), purchasedBlocks: vi.fn(async () => [1]) });
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      expect(today).toMatchObject({ status: "ready", blockPosition: 1, weekInBlock: 4, day: DAYS[0], finished: { scope: "blocks", firstBlock: 1, lastBlock: 1, canBuyMore: true } });
      expect(repo.purchasedBlocks).toHaveBeenCalledWith("p-1");
    });

    it("says she finished the whole program when she bought every block", async () => {
      const repo = repository({ activeEnrollment: vi.fn(async () => finishedEnrollment), purchasedBlocks: vi.fn(async () => [1, 2, 3, 4, 5, 6]) });
      expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ finished: { scope: "program", canBuyMore: false } });
    });

    it("leaves an open program without the finished mark", async () => {
      const repo = repository({ purchasedBlocks: vi.fn(async () => [1]) });
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      expect(today).not.toHaveProperty("finished");
      expect(repo.purchasedBlocks).not.toHaveBeenCalled();
    });
  });

  // Gradual publishing (odd/tasks/e27-strength-launch.md S6).
  describe("what is not published yet", () => {
    const GYM = { environment: "gym" as const, templateId: "t-2", title: "Gimnasio básico", weekOffset: 4 };
    const HOME = { environment: "home" as const, templateId: "t-1", title: "Casa básico", weekOffset: 4 };

    it("says the week opens soon when her current week is not published, instead of the routine being prepared", async () => {
      const repo = repository({ weekPublished: vi.fn(async () => false) });
      expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toEqual({
        status: "week_soon",
        programTitle: "Guía anual",
        blockPosition: 1,
        blockTitle: "Bloque 2",
        weekInBlock: 1,
      });
      expect(repo.weekPublished).toHaveBeenCalledWith("p-1", 1, 1);
      expect(repo.exercises).not.toHaveBeenCalled();
    });

    it("says the week opens soon when every version of the week is unpublished", async () => {
      const repo = repository({ routinesForBlock: vi.fn(async () => []), unpublishedVersions: vi.fn(async () => ["home" as const]) });
      expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ status: "week_soon", weekInBlock: 1 });
    });

    it("keeps the routine-being-prepared state when the block has no routine at all", async () => {
      const repo = repository({ routinesForBlock: vi.fn(async () => []) });
      expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ status: "no_routine" });
    });

    it("does not silently show another version when hers is unpublished: it shows the published one with a notice and lists only that one", async () => {
      const repo = repository({
        profile: vi.fn(async () => ({ environment: "gym", level: "basic" }) as const),
        routinesForBlock: vi.fn(async () => [HOME]),
        unpublishedVersions: vi.fn(async () => ["gym" as const]),
      });
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      expect(today).toMatchObject({ status: "ready", environment: "home", versions: ["home"], unpublishedVersion: "gym" });
      expect(repo.unpublishedVersions).toHaveBeenCalledWith("b-2", "basic");
    });

    it("shows no notice when her version is published, and never asks", async () => {
      const repo = repository({ profile: vi.fn(async () => ({ environment: "gym", level: "basic" }) as const), routinesForBlock: vi.fn(async () => [HOME, GYM]) });
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      expect(today).toMatchObject({ status: "ready", environment: "gym", versions: ["gym", "home"] });
      expect(today).not.toHaveProperty("unpublishedVersion");
      expect(repo.unpublishedVersions).not.toHaveBeenCalled();
    });
  });

  // Each read is a round trip to the database: reads that do not depend on each other go together.
  describe("independent reads go together", () => {
    function gate<T>(value: T) {
      let open: () => void = () => undefined;
      const opened = new Promise<void>((resolve) => (open = resolve));
      return { read: vi.fn(async () => (await opened, value)), open };
    }

    it("asks for her profile while her enrollment is on its way", async () => {
      const enrollment = gate(ENROLLMENT);
      const repo = repository({ activeEnrollment: enrollment.read });
      const today = readToday(repo, { userId: "u-1", today: "2026-12-01" });
      await vi.waitFor(() => expect(repo.profile).toHaveBeenCalledWith("u-1"));
      enrollment.open();
      expect(await today).toMatchObject({ status: "ready" });
    });

    it("asks for the completed days while her block and routine are on their way", async () => {
      const block = gate(BLOCK);
      const repo = repository({ block: block.read });
      const today = readToday(repo, { userId: "u-1", today: "2026-12-01" });
      await vi.waitFor(() => expect(repo.completedDays).toHaveBeenCalledWith("e-1", 1, 1));
      block.open();
      expect(await today).toMatchObject({ status: "ready" });
    });

    it("asks for the day's open session, diary and exercises together", async () => {
      const session = gate(null);
      const repo = repository({ openSession: session.read, completedDays: vi.fn(async () => [1]) });
      const today = readToday(repo, { userId: "u-1", today: "2026-12-01", dayIndex: 1 });
      await vi.waitFor(() => {
        expect(repo.exercises).toHaveBeenCalledWith("d-1");
        expect(repo.sessionDiary).toHaveBeenCalledWith({ enrollmentId: "e-1", blockPosition: 1, week: 1, dayIndex: 1 });
      });
      session.open();
      expect(await today).toMatchObject({ status: "ready" });
    });

    it("still says no enrollment when reading her profile fails, as before", async () => {
      const repo = repository({ activeEnrollment: vi.fn(async () => null), profile: vi.fn(async () => Promise.reject(new Error("profile down"))) });
      expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_enrollment" });
    });

    it("still says no onboarding when the completed days read, started early, fails, and leaves no unhandled rejection", async () => {
      const unhandled = vi.fn();
      process.on("unhandledRejection", unhandled);
      try {
        // A plain function: a vi.fn spy subscribes to the promise it returns, which hides an unhandled rejection.
        const repo = repository({ profile: vi.fn(async () => null), completedDays: () => Promise.reject(new Error("sessions down")) });
        expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_onboarding" });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(unhandled).not.toHaveBeenCalled();
      } finally {
        process.off("unhandledRejection", unhandled);
      }
    });

    it("still fails when a read it needs fails", async () => {
      const repo = repository({ completedDays: vi.fn(async () => Promise.reject(new Error("sessions down"))) });
      await expect(readToday(repo, { userId: "u-1", today: "2026-12-01" })).rejects.toThrow("sessions down");
    });
  });

  it("says why there is no workout: no enrollment, not started, no onboarding, no routine", async () => {
    expect(await readToday(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_enrollment" });
    expect(await readToday(repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: null })) }), { userId: "u-1", today: "2026-12-01" })).toEqual({
      status: "not_started",
      programTitle: "Guía anual",
      startsOn: "2026-12-01",
    });
    expect(await readToday(repository({ profile: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_onboarding" });
    const noRoutine = { status: "no_routine", programTitle: "Guía anual", blockPosition: 1, blockTitle: "Bloque 2" };
    expect(await readToday(repository({ routinesForBlock: vi.fn(async () => []) }), { userId: "u-1", today: "2026-12-01" })).toEqual(noRoutine);
    expect(await readToday(repository({ days: vi.fn(async () => []) }), { userId: "u-1", today: "2026-12-01" })).toEqual(noRoutine);
    expect(await readToday(repository({ block: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ ...noRoutine, blockTitle: null });
  });

  // odd/tasks/e27-strength-launch.md S4: a purchase of a pre-sale starts later.
  it("tells her when her program starts while her only enrollment is still ahead, with nothing to train", async () => {
    const upcomingEnrollment = vi.fn(async () => ({ programTitle: "Sistema de Fuerza Progresiva", startsOn: "2027-01-15" }));
    const repo = repository({ activeEnrollment: vi.fn(async () => null), upcomingEnrollment });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-21" })).toEqual({
      status: "not_started",
      programTitle: "Sistema de Fuerza Progresiva",
      startsOn: "2027-01-15",
    });
    expect(upcomingEnrollment).toHaveBeenCalledWith("u-1", "2026-12-21");
  });

  it("keeps her active enrollment when she also has one that starts later", async () => {
    const upcomingEnrollment = vi.fn(async () => ({ programTitle: "Sistema de Fuerza Progresiva", startsOn: "2027-01-15" }));
    const repo = repository({ upcomingEnrollment });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ status: "ready" });
    expect(upcomingEnrollment).not.toHaveBeenCalled();
  });

  // odd/tasks/e14-wix-parity.md S1: the follow-along video (home or the gym's functional area) and the
  // machines version of the same day; she switches between them on the day itself.
  // odd/tasks/e14-wix-parity.md S3: the diary of the day's completed session.
  it("returns the diary of the completed day, and none while the day is pending", async () => {
    const diary = { sessionId: "s-7", feeling: "Bien", toImprove: null, rpe: 8 };
    const repo = repository({ completedDays: vi.fn(async () => [1]), sessionDiary: vi.fn(async () => diary) });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-01", dayIndex: 1 })).toMatchObject({ diary });
    // By day index: a day completed in the other version still shows its diary (S1).
    expect(repo.sessionDiary).toHaveBeenCalledWith({ enrollmentId: "e-1", blockPosition: 1, week: 1, dayIndex: 1 });
    const pending = repository();
    expect(await readToday(pending, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ diary: null });
    expect(pending.sessionDiary).not.toHaveBeenCalled();
  });

  describe("home and gym versions of the day", () => {
    const HOME = { environment: "home", templateId: "t-home", title: "Casa básico", weekOffset: 0 } as const;
    const GYM = { environment: "gym", templateId: "t-gym", title: "Gimnasio básico", weekOffset: 4 } as const;
    const HOME_DAYS: DaySummary[] = [
      { id: "h-1", dayIndex: 1, title: "Tren inferior", video: null },
      { id: "h-3", dayIndex: 3, title: "Core pilates", video: null },
    ];
    const GYM_DAYS: DaySummary[] = [
      { id: "g-1", dayIndex: 1, title: "Glúteo con máquinas", video: null },
      { id: "g-2", dayIndex: 2, title: "Tren superior", video: null },
    ];
    function twoVersions(overrides: Partial<WorkoutRepository> = {}) {
      return repository({
        routinesForBlock: vi.fn(async () => [GYM, HOME]),
        days: vi.fn(async (templateId: string) => (templateId === "t-home" ? HOME_DAYS : GYM_DAYS)),
        ...overrides,
      });
    }

    it("opens the version of her onboarding environment first and lists both versions of the day", async () => {
      const repo = twoVersions();
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      expect(today).toMatchObject({ status: "ready", environment: "home", versions: ["home", "gym"], routineTitle: "Casa básico", day: HOME_DAYS[0] });
      expect(repo.days).toHaveBeenCalledWith("t-home", 1);
      expect(repo.days).toHaveBeenCalledWith("t-gym", 5);
      expect(repo.exercises).toHaveBeenCalledWith("h-1");
    });

    it("opens the version she switches to", async () => {
      const repo = twoVersions();
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01", environment: "gym" });
      expect(today).toMatchObject({ environment: "gym", versions: ["home", "gym"], routineTitle: "Gimnasio básico", day: GYM_DAYS[0] });
      expect(repo.exercises).toHaveBeenCalledWith("g-1");
      expect(repo.openSession).toHaveBeenCalledWith({ enrollmentId: "e-1", dayId: "g-1", blockPosition: 1, week: 1 });
    });

    it("shows a day only one version has in that version, with no switch", async () => {
      const gymOnly = await readToday(twoVersions(), { userId: "u-1", today: "2026-12-01", dayIndex: 2 });
      expect(gymOnly).toMatchObject({ environment: "gym", versions: ["gym"], day: GYM_DAYS[1] });
      const homeOnly = await readToday(twoVersions(), { userId: "u-1", today: "2026-12-01", dayIndex: 3, environment: "gym" });
      expect(homeOnly).toMatchObject({ environment: "home", versions: ["home"], day: HOME_DAYS[1] });
    });

    it("lists the days of both versions and counts a day completed in either version", async () => {
      const today = await readToday(twoVersions({ completedDays: vi.fn(async () => [1]) }), { userId: "u-1", today: "2026-12-01" });
      if (today.status !== "ready") throw new Error("expected ready");
      expect(today.days.map((day) => [day.dayIndex, day.title])).toEqual([
        [1, "Tren inferior"],
        [2, "Tren superior"],
        [3, "Core pilates"],
      ]);
      expect(today).toMatchObject({ nextDayIndex: 2, environment: "gym", day: GYM_DAYS[1] });
    });

    it("keeps the single version as before when the block has one routine", async () => {
      expect(await readToday(repository(), { userId: "u-1", today: "2026-12-01", environment: "gym" })).toMatchObject({
        environment: "home",
        versions: ["home"],
        day: DAYS[0],
      });
    });
  });

  describe("progression suggestion", () => {
    const squat = { id: "de-1", exerciseId: "x-1", setsScheme: [{ count: 3, unit: "reps", amount: 8, amountMax: 12 }] };
    const plank = { id: "de-2", exerciseId: "x-2", setsScheme: [{ count: 2, unit: "seconds", amount: 30 }] };
    const topSession = { sets: [1, 2, 3].map(() => ({ weightKg: 40, reps: 12, durationS: null, rpe: 7 })) };
    const withHistory = (overrides: Partial<WorkoutRepository> = {}) =>
      repository({
        exercises: vi.fn(async () => [squat, plank] as never),
        recentSessions: vi.fn(async () => ({ "x-1": [topSession, topSession] })),
        ...overrides,
      });

    async function ready(repo: WorkoutRepository) {
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      if (today.status !== "ready") throw new Error("expected ready");
      return today;
    }

    it("suggests per exercise from its last completed sessions, and none without history (S5)", async () => {
      const repo = withHistory();
      const today = await ready(repo);
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: "add_load", amount: 2.5, unit: "kg" });
      expect(today.exercises[1]?.suggestion).toBeNull();
      expect(repo.recentSessions).toHaveBeenCalledWith(["x-1", "x-2"]);
    });

    it("passes the block's gate and her latest weekly fatigue to the engine", async () => {
      const repo = withHistory({
        blockProgression: vi.fn(async () => ({ ...RULE, progressionRule: "fatigue_gate" as const, fatigueGate: 8 })),
        latestWeeklyFatigue: vi.fn(async () => 9),
      });
      const today = await ready(repo);
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: "hold" });
      expect(repo.latestWeeklyFatigue).toHaveBeenCalledWith("e-1");
    });

    it("never changes the prefill or the prescription (S4)", async () => {
      const earlier = { weightKg: 40, reps: 12, durationS: null, rpe: 7 };
      const today = await ready(withHistory({ latestSetValues: vi.fn(async () => ({ "x-1": earlier })) }));
      expect(today.exercises[0]).toMatchObject({ prefill: earlier, setsScheme: squat.setsScheme });
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: expect.any(String), reason: expect.any(String) });
    });
  });
});
