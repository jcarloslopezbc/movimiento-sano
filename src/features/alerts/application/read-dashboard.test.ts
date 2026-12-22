import { describe, expect, it } from "vitest";

import type { BlockRoutine, ProgressRepository } from "@/features/progress/application/ports";

import type { AlertRecord } from "../domain/alerts";
import type { ActiveStudent, AlertRepository, DashboardSource } from "./ports";
import { readCoachDashboard } from "./read-dashboard";

const TODAY = "2026-12-04";

function student(id: string, overrides: Partial<ActiveStudent> = {}): ActiveStudent {
  return {
    userId: id,
    enrollmentId: `e-${id}`,
    programId: "p1",
    programTitle: "Guía Anual",
    startsOn: "2026-12-01",
    position: { blockPosition: 1, weekInBlock: 1 },
    ...overrides,
  };
}

function alertOf(id: string, userId: string, kind: AlertRecord["kind"], status: AlertRecord["status"]): AlertRecord {
  return { id, userId, student: `${userId}@example.com`, kind, status, payload: {}, createdAt: "2026-12-04T13:00:00Z", acknowledgedAt: null, resolvedAt: null, note: null, checkInNote: null };
}

// Two prescribed days in week 1 of block 1; `done` completed sessions per student.
function progress(done: Record<string, number>): ProgressRepository {
  const routine: BlockRoutine = { blockPosition: 1, weekOffset: 0, days: [{ weekFrom: 1, weekTo: 4, dayIndex: 1 }, { weekFrom: 1, weekTo: 4, dayIndex: 2 }] };
  return {
    async profile() {
      return { environment: "gym", level: "basic" };
    },
    async routines() {
      return [routine];
    },
    async completedSessions(enrollmentId: string) {
      return Array.from({ length: done[enrollmentId.replace("e-", "")] ?? 0 }, (_, index) => ({ blockPosition: 1, week: 1, dayIndex: index + 1 }));
    },
  } as unknown as ProgressRepository;
}

function source(students: ActiveStudent[], lastSessions: Record<string, string> = {}): DashboardSource {
  return {
    async activeStudents() {
      return students;
    },
    async pendingTransfers() {
      return { count: 3, totalMxn: 13270 };
    },
    async emails(ids: string[]) {
      return new Map(ids.map((id) => [id, `${id}@example.com`]));
    },
    async lastSessions(ids: string[]) {
      return new Map(ids.flatMap((id) => (lastSessions[id] ? [[id, lastSessions[id]] as [string, string]] : [])));
    },
  };
}

const alerts = (list: AlertRecord[]): AlertRepository => ({ list: async () => list }) as unknown as AlertRepository;

describe("readCoachDashboard", () => {
  it("computes the KPIs from the active students, the alerts and the pending transfers", async () => {
    const result = await readCoachDashboard(
      {
        source: source([student("a"), student("b"), student("c")]),
        progress: progress({ a: 2, b: 1, c: 0 }),
        alerts: alerts([
          alertOf("1", "a", "pain_reported", "open"),
          alertOf("2", "b", "inactive", "acknowledged"),
          alertOf("3", "c", "inactive", "resolved"),
        ]),
      },
      TODAY,
    );
    expect(result.kpis).toEqual({
      activeStudents: 3,
      averageAdherence: 50, // (100 + 50 + 0) / 3
      unresolved: { total: 2, byKind: { pain_reported: 1, high_fatigue_streak: 0, inactive: 1 } },
      pendingTransfers: { count: 3, totalMxn: 13270 },
    });
    expect(result.alerts.map((a) => a.id)).toEqual(["1", "2", "3"]);
  });

  it("lists the most recent students with block, week, adherence and her most pressing alert", async () => {
    const result = await readCoachDashboard(
      {
        source: source([student("a"), student("b")], { "e-a": "2026-12-04T14:30:00Z" }),
        progress: progress({ a: 1, b: 2 }),
        alerts: alerts([alertOf("1", "a", "pain_reported", "open"), alertOf("2", "a", "inactive", "open"), alertOf("3", "b", "inactive", "resolved")]),
      },
      TODAY,
    );
    expect(result.recent).toEqual([
      { userId: "a", student: "a@example.com", programTitle: "Guía Anual", startsOn: "2026-12-01", notStarted: false, blockPosition: 1, week: 1, environment: "gym", level: "basic", lastSessionAt: "2026-12-04T14:30:00Z", adherence: 50, status: { label: "Alerta dolor", tone: "danger" } },
      { userId: "b", student: "b@example.com", programTitle: "Guía Anual", startsOn: "2026-12-01", notStarted: false, blockPosition: 1, week: 1, environment: "gym", level: "basic", lastSessionAt: null, adherence: 100, status: { label: "Sin alertas", tone: "success" } },
    ]);
  });

  it("caps the recent table at 8 but counts every active student", async () => {
    const many = Array.from({ length: 11 }, (_, index) => student(`s${index}`));
    const result = await readCoachDashboard({ source: source(many), progress: progress({}), alerts: alerts([]) }, TODAY);
    expect(result.recent).toHaveLength(8);
    expect(result.kpis.activeStudents).toBe(11);
  });

  it("shows her stored position, not one from dates", async () => {
    const longAgo = student("a", { startsOn: "2026-08-01", position: { blockPosition: 2, weekInBlock: 4 } });
    const result = await readCoachDashboard({ source: source([longAgo]), progress: progress({}), alerts: alerts([]) }, TODAY);
    expect(result.recent[0]).toMatchObject({ blockPosition: 2, week: 4 });
  });

  it("marks a student whose program starts later as enrolled and 'Por empezar', without adherence", async () => {
    const future = student("a", { startsOn: "2027-01-15", position: null });
    const result = await readCoachDashboard({ source: source([future]), progress: progress({}), alerts: alerts([]) }, TODAY);
    expect(result.kpis.activeStudents).toBe(1);
    expect(result.recent[0]).toMatchObject({
      userId: "a",
      startsOn: "2027-01-15",
      notStarted: true,
      blockPosition: null,
      week: null,
      adherence: null,
      lastSessionAt: null,
      status: { label: "Por empezar", tone: "muted" },
    });
  });

  it("has no adherence for a student without a position, and none to average with nobody", async () => {
    const notStarted = student("a", { position: null });
    const result = await readCoachDashboard({ source: source([notStarted]), progress: progress({}), alerts: alerts([]) }, TODAY);
    expect(result.recent[0]).toMatchObject({ blockPosition: null, week: null, adherence: null });
    expect(result.kpis.averageAdherence).toBeNull();
    const empty = await readCoachDashboard({ source: source([]), progress: progress({}), alerts: alerts([]) }, TODAY);
    expect(empty.kpis).toMatchObject({ activeStudents: 0, averageAdherence: null });
    expect(empty.recent).toEqual([]);
  });
});
