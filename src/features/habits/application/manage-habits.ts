// Staff keep the habit list (odd/tasks/e14-wix-parity.md S4): add at the end, rename, turn on or off.
// A habit is never deleted, so the checks students already made keep their habit.

export type AdminHabit = { id: string; title: string; isActive: boolean };

export interface HabitAdminRepository {
  // Every habit, active or not, in its order.
  allHabits(): Promise<AdminHabit[]>;
  // Adds a habit after the last one.
  add(title: string): Promise<void>;
  update(id: string, changes: { title: string; isActive: boolean }): Promise<void>;
}

export type ManageHabitResult = { status: "saved" } | { status: "invalid"; message: string } | { status: "unavailable"; message: string };

const TITLE_MAX = 80;
const INVALID = { status: "invalid", message: "Escribe el hábito (máximo 80 caracteres)." } as const;
const UNAVAILABLE = { status: "unavailable", message: "No pudimos guardar. Inténtalo de nuevo en un momento." } as const;

function title(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return value.length >= 1 && value.length <= TITLE_MAX ? value : null;
}

export async function addHabit(repository: HabitAdminRepository, input: { title: unknown }): Promise<ManageHabitResult> {
  const value = title(input.title);
  if (!value) return INVALID;
  try {
    await repository.add(value);
    return { status: "saved" };
  } catch {
    return UNAVAILABLE;
  }
}

export async function updateHabit(repository: HabitAdminRepository, input: { id: string; title: unknown; isActive: boolean }): Promise<ManageHabitResult> {
  const value = title(input.title);
  if (!value) return INVALID;
  try {
    await repository.update(input.id, { title: value, isActive: input.isActive });
    return { status: "saved" };
  } catch {
    return UNAVAILABLE;
  }
}
