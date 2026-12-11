import type { LibraryCategory, LibraryEntry } from "../domain/library";

// What the library screen needs from storage (Supabase student client in production: RLS lets only
// students with an active enrollment read categories, items and their videos). Reads throw when
// storage fails.
export interface LibraryRepository {
  // Whether she has an active enrollment started by `today` (same rule as the Today screen).
  hasActiveEnrollment(userId: string, today: string): Promise<boolean>;
  categories(): Promise<LibraryCategory[]>;
  // Video items and the catalog exercises that have a demo video, each with its categories.
  items(): Promise<LibraryEntry[]>;
}
