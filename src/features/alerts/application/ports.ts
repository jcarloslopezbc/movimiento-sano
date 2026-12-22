import type { Position } from "@/features/workout-session/domain/today";
import type { AlertRecord, AlertStatus } from "../domain/alerts";
import type { AlertSettings } from "../domain/settings";

// What the coach panel needs from storage (the Supabase staff client in production: RLS lets only
// staff read alerts and settings). Reads and writes throw when storage fails.
export interface AlertRepository {
  // The unresolved alerts and the latest resolved ones, newest first.
  list(): Promise<AlertRecord[]>;
  // The alert after the change; null when it does not exist. An alert that was already resolved comes
  // back unchanged, so the returned status says what happened.
  acknowledge(id: string): Promise<{ status: AlertStatus } | null>;
  resolve(id: string, note: string): Promise<{ status: AlertStatus; note: string | null } | null>;
  settings(): Promise<AlertSettings>;
  saveSettings(settings: AlertSettings): Promise<void>;
}

// One student with an active enrollment (started or pre-start, decision 2026-12-22). When she has
// several, a started enrollment wins, then the one she chose, else the latest started.
export type ActiveStudent = {
  userId: string;
  enrollmentId: string;
  programId: string;
  programTitle: string;
  startsOn: string;
  // Her stored block and week (odd/tasks/e21-week-by-completion.md S2); `enrollmentId` is the
  // enrollment holding that block.
  position: Position | null;
};

export interface DashboardSource {
  // Most recently started first.
  activeStudents(today: string): Promise<ActiveStudent[]>;
  pendingTransfers(): Promise<{ count: number; totalMxn: number }>;
  // Only asked for the students the recent table shows.
  emails(userIds: string[]): Promise<Map<string, string>>;
  lastSessions(enrollmentIds: string[]): Promise<Map<string, string>>;
}
