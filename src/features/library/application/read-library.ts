import type { LibraryCategory, LibraryEntry } from "../domain/library";
import type { LibraryRepository } from "./ports";

export type LibrarySection = { category: LibraryCategory; entries: LibraryEntry[] };
export type Library =
  | { status: "no_enrollment" }
  | { status: "not_started"; programTitle: string; startsOn: string }
  | { status: "ready"; sections: LibrarySection[] };

// The library of a student with an enrollment: the coach's categories in order; inside each one its
// videos first (by their position in it), then its exercises (by theirs). A category with nothing
// to show is left out.
export async function readLibrary(repository: LibraryRepository, input: { userId: string; today: string }): Promise<Library> {
  if (!(await repository.hasActiveEnrollment(input.userId, input.today))) {
    const upcoming = await repository.upcomingEnrollment(input.userId, input.today);
    return upcoming ? { status: "not_started", programTitle: upcoming.programTitle, startsOn: upcoming.startsOn } : { status: "no_enrollment" };
  }
  const [categories, entries] = await Promise.all([repository.categories(), repository.items()]);
  const sections = [...categories]
    .sort((a, b) => a.position - b.position)
    .map((category) => {
      const inCategory = entries.filter((entry) => entry.categoryIds.includes(category.id));
      const byPosition = (a: LibraryEntry, b: LibraryEntry) => (a.positions[category.id] ?? 0) - (b.positions[category.id] ?? 0);
      return {
        category,
        entries: [
          ...inCategory.filter((entry) => entry.kind === "video").sort(byPosition),
          ...inCategory.filter((entry) => entry.kind === "exercise").sort(byPosition),
        ],
      };
    })
    .filter((section) => section.entries.length > 0);
  return { status: "ready", sections };
}
