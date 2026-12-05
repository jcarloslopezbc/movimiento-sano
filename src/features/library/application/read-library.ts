import { LIBRARY_CATEGORIES, type LibraryEntry } from "../domain/library";
import type { LibraryRepository } from "./ports";

export type Library = { status: "no_enrollment" } | { status: "ready"; items: LibraryEntry[] };

// The library of a student with an enrollment: items by category, then by the coach's position.
export async function readLibrary(repository: LibraryRepository, input: { userId: string; today: string }): Promise<Library> {
  if (!(await repository.hasActiveEnrollment(input.userId, input.today))) return { status: "no_enrollment" };
  const items = await repository.items();
  const order = (item: LibraryEntry) => LIBRARY_CATEGORIES.indexOf(item.category);
  return { status: "ready", items: [...items].sort((a, b) => order(a) - order(b) || a.position - b.position) };
}
