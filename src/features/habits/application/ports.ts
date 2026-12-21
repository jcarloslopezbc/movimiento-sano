import type { Habit, HabitCheck } from "../domain/habits";

// Storage of the weekly habits (Supabase student client in production: RLS keeps her checks hers).
export interface HabitRepository {
  // The habits staff keep active, in their order.
  activeHabits(): Promise<Habit[]>;
  // Her checks between two dates, both included.
  checks(userId: string, from: string, to: string): Promise<HabitCheck[]>;
  // Idempotent: checking twice keeps one check; unchecking a day without a check does nothing.
  check(userId: string, habitId: string, day: string): Promise<void>;
  uncheck(userId: string, habitId: string, day: string): Promise<void>;
  // Whether she may check habits at all (odd/tasks/e27-strength-launch.md S7): false when every program of
  // hers is finished. The database decides it; the write is refused there too.
  canLog(userId: string): Promise<boolean>;
}
