// What the message composer (push-notifications T9b: S3) needs from storage. In production the
// implementation is the signed-in staff member's session Supabase client: RLS lets staff read the
// broadcasts and insert only their own, and the RPCs do the audience maths. Reads and writes throw
// when storage fails; the actions catch and explain.
import type { BroadcastAudience } from "../domain/broadcast";

// One row of the history, already mapped to the domain shape.
export type BroadcastRow = {
  id: string;
  title: string;
  body: string;
  url: string;
  audience: BroadcastAudience;
  status: "scheduled" | "sent" | "cancelled";
  scheduledAt: string;
  sentAt: string | null;
  recipientsCount: number | null;
};

export type ProgramOption = { id: string; title: string };

export type StudentMatch = { userId: string; email: string; displayName: string | null };

export interface BroadcastRepository {
  // The latest 50 broadcasts, newest first.
  list(): Promise<BroadcastRow[]>;
  // The programs for the audience picker, ordered by title.
  programs(): Promise<ProgramOption[]>;
  // The staff-only email lookup (find_user_by_email); null when no user has that email.
  studentByEmail(lookup: string): Promise<StudentMatch | null>;
  // How to name one student in the labels: her display name, else her email.
  studentNames(userIds: string[]): Promise<Map<string, string>>;
  // How many students the audience resolves to (broadcast_recipients).
  countAudience(audience: BroadcastAudience): Promise<number>;
  // Writes the row with the composer's data and the signed-in staff id (created_by). The cron
  // delivers it when scheduled_at is due; sending never happens here.
  insert(input: { title: string; body: string; url: string; audience: BroadcastAudience; scheduledAt: Date }): Promise<void>;
  // cancel_broadcast: true when a scheduled row flipped to cancelled.
  cancel(id: string): Promise<boolean>;
}
