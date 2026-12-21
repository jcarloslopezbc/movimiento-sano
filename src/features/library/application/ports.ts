import type { LibraryCategory, LibraryEntry } from "../domain/library";

// What the library screen needs from storage (Supabase student client in production: RLS lets only
// students with an active enrollment read categories, items and their videos). Reads throw when
// storage fails.
export interface LibraryRepository {
  // Whether she has an active enrollment started by `today` (same rule as the Today screen).
  hasActiveEnrollment(userId: string, today: string): Promise<boolean>;
  // Her purchase that starts later, when she has no active one (odd/tasks/e27-strength-launch.md S4).
  upcomingEnrollment(userId: string, today: string): Promise<{ programTitle: string; startsOn: string } | null>;
  categories(): Promise<LibraryCategory[]>;
  // Video items and the catalog exercises that have a demo video, each with its categories.
  items(): Promise<LibraryEntry[]>;
}
