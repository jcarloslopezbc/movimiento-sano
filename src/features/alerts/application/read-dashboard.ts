import { adherence, prescribedDaysAcross } from "@/features/progress/domain/adherence";
import type { ProgressRepository } from "@/features/progress/application/ports";

import { type AlertKind, type AlertRecord, isUnresolved, summarizeUnresolved, type UnresolvedSummary } from "../domain/alerts";
import { averageAdherence, studentAlertStatus, type StatusTone } from "../domain/dashboard";
import type { ActiveStudent, AlertRepository, DashboardSource } from "./ports";

export type RecentStudent = {
  userId: string;
  student: string;
  programTitle: string;
  startsOn: string;
  // Her program opens after today: shown as "Por empezar" and "Empieza el …" in the table.
  notStarted: boolean;
  blockPosition: number | null;
  week: number | null;
  environment: "gym" | "home" | null;
  level: "basic" | "intermediate" | "advanced" | null;
  lastSessionAt: string | null;
  adherence: number | null;
  status: { label: string; tone: StatusTone };
};

export type CoachDashboard = {
  kpis: {
    activeStudents: number;
    averageAdherence: number | null;
    unresolved: UnresolvedSummary;
    pendingTransfers: { count: number; totalMxn: number };
  };
  alerts: AlertRecord[];
  recent: RecentStudent[];
};

type Dependencies = {
  source: DashboardSource;
  // Read with the staff client: staff read every enrollment, session and onboarding answer.
  progress: Pick<ProgressRepository, "profile" | "routines" | "completedSessions">;
  alerts: Pick<AlertRepository, "list">;
};

const RECENT_LIMIT = 8;

// Adherence of the current block, with the E8 rules (`adherence` and `prescribedDays` of the progress
// feature): sessions completed over the days prescribed in the weeks elapsed. The Today and Progress
// screens read the same stored position, so the coach and the student see the same block and week.
async function studentFigures(progress: Dependencies["progress"], student: ActiveStudent) {
  const position = student.position;
  const profile = await progress.profile(student.userId);
  if (!position) return { position: null, profile, percent: null };
  const [routines, sessions] = await Promise.all([
    profile ? progress.routines(student.programId, profile.level) : Promise.resolve([]),
    progress.completedSessions(student.enrollmentId),
  ]);
  const blockRoutines = routines.filter((candidate) => candidate.blockPosition === position.blockPosition);
  const result = adherence({
    blockPosition: position.blockPosition,
    weekInBlock: position.weekInBlock,
    sessions,
    prescribedInWeek: (week) => prescribedDaysAcross(blockRoutines, week),
  });
  return { position, profile, percent: result.percent };
}

// What /admin shows (odd/tasks/e7-check-ins.md S5): KPIs, the alerts inbox and the recent students.
export async function readCoachDashboard(dependencies: Dependencies, today: string): Promise<CoachDashboard> {
  const [students, pendingTransfers, alerts] = await Promise.all([
    dependencies.source.activeStudents(today),
    dependencies.source.pendingTransfers(),
    dependencies.alerts.list(),
  ]);
  const figures = await Promise.all(students.map((student) => studentFigures(dependencies.progress, student)));
  const shown = students.slice(0, RECENT_LIMIT);
  const [emails, lastSessions] = await Promise.all([
    dependencies.source.emails(shown.map((student) => student.userId)),
    dependencies.source.lastSessions(shown.map((student) => student.enrollmentId)),
  ]);

  const openKinds = new Map<string, AlertKind[]>();
  for (const alert of alerts) {
    if (!isUnresolved(alert.status)) continue;
    openKinds.set(alert.userId, [...(openKinds.get(alert.userId) ?? []), alert.kind]);
  }

  return {
    kpis: {
      activeStudents: students.length,
      averageAdherence: averageAdherence(figures.map((figure) => figure.percent)),
      unresolved: summarizeUnresolved(alerts),
      pendingTransfers,
    },
    alerts,
    recent: shown.map((student, index) => {
      const figure = figures[index]!;
      const kinds = openKinds.get(student.userId) ?? [];
      const notStarted = student.startsOn > today;
      return {
        userId: student.userId,
        student: emails.get(student.userId) ?? student.userId,
        programTitle: student.programTitle,
        startsOn: student.startsOn,
        notStarted,
        blockPosition: figure.position?.blockPosition ?? null,
        week: figure.position?.weekInBlock ?? null,
        environment: figure.profile?.environment ?? null,
        level: figure.profile?.level ?? null,
        lastSessionAt: lastSessions.get(student.enrollmentId) ?? null,
        adherence: figure.percent,
        status:
          kinds.length === 0 && notStarted
            ? { label: "Por empezar", tone: "muted" }
            : studentAlertStatus(kinds),
      };
    }),
  };
}
