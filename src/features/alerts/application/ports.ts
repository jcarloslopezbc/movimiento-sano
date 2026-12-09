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

// One student with an active enrollment today (the latest started when she has several).
export type ActiveStudent = {
  userId: string;
  enrollmentId: string;
  programId: string;
  programTitle: string;
  startsOn: string;
  unlockOffset: number;
  blockFrom: number | null;
  blockTo: number | null;
  // Blocks the program has: a whole-program enrollment (null range) and the drip stop at its last block.
  blockCount: number;
};

export interface DashboardSource {
  // Most recently started first.
  activeStudents(today: string): Promise<ActiveStudent[]>;
  pendingTransfers(): Promise<{ count: number; totalMxn: number }>;
  // Only asked for the students the recent table shows.
  emails(userIds: string[]): Promise<Map<string, string>>;
  lastSessions(enrollmentIds: string[]): Promise<Map<string, string>>;
}
