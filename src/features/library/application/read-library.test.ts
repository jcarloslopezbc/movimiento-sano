import { describe, expect, it, vi } from "vitest";

import type { LibraryCategory, LibraryEntry } from "../domain/library";
import type { LibraryRepository } from "./ports";
import { readLibrary } from "./read-library";

const video = { provider: "bunny", providerId: "v", libraryId: null, durationSeconds: null, thumbnailFileName: null } as const;
const cat = (id: string, position: number): LibraryCategory => ({ id, name: `Cat ${id}`, position });
// `placements` is the position inside each category the entry belongs to.
const item = (id: string, placements: Record<string, number>): LibraryEntry => ({
  kind: "video", id, categoryIds: Object.keys(placements), positions: placements,
  level: null, bodyZones: [], conditions: [], whenToUseMd: null, video: { ...video, title: id },
});
const exercise = (id: string, placements: Record<string, number>): LibraryEntry => ({
  kind: "exercise", id, categoryIds: Object.keys(placements), positions: placements,
  name: id, cuesMd: null, muscleGroups: [], equipment: [], video: { ...video, title: id },
});

function repository(categories: LibraryCategory[], entries: LibraryEntry[], overrides: Partial<LibraryRepository> = {}): LibraryRepository {
  return { hasActiveEnrollment: vi.fn(async () => true), upcomingEnrollment: vi.fn(async () => null), categories: vi.fn(async () => categories), items: vi.fn(async () => entries), ...overrides };
}
const INPUT = { userId: "u-1", today: "2027-01-04" };
const ids = (entries: LibraryEntry[]) => entries.map((entry) => entry.id);

describe("readLibrary", () => {
  it("says there is no enrollment and reads nothing", async () => {
    const repo = repository([], [], { hasActiveEnrollment: vi.fn(async () => false) });
    expect(await readLibrary(repo, INPUT)).toEqual({ status: "no_enrollment" });
    expect(repo.items).not.toHaveBeenCalled();
    expect(repo.categories).not.toHaveBeenCalled();
    expect(repo.hasActiveEnrollment).toHaveBeenCalledWith("u-1", "2027-01-04");
  });

  it("says when her program starts, and reads nothing, when she only has a purchase that starts later (odd/tasks/e27-strength-launch.md S4)", async () => {
    const repo = repository([], [], {
      hasActiveEnrollment: vi.fn(async () => false),
      upcomingEnrollment: vi.fn(async () => ({ programTitle: "Sistema de Fuerza Progresiva", startsOn: "2027-01-15" })),
    });
    expect(await readLibrary(repo, INPUT)).toEqual({ status: "not_started", programTitle: "Sistema de Fuerza Progresiva", startsOn: "2027-01-15" });
    expect(repo.upcomingEnrollment).toHaveBeenCalledWith("u-1", "2027-01-04");
    expect(repo.items).not.toHaveBeenCalled();
  });

  it("orders the categories by the coach's position", async () => {
    const result = await readLibrary(repository([cat("b", 2), cat("a", 1)], [item("x", { a: 1, b: 1 })]), INPUT);
    expect(result.status === "ready" && result.sections.map((section) => section.category.id)).toEqual(["a", "b"]);
  });

  it("lists the videos of a category by their position in it, before its exercises", async () => {
    const entries = [exercise("e1", { a: 1 }), item("v2", { a: 2 }), exercise("e0", { a: 0 }), item("v1", { a: 1 })];
    const result = await readLibrary(repository([cat("a", 1)], entries), INPUT);
    expect(result.status === "ready" && ids(result.sections[0]!.entries)).toEqual(["v1", "v2", "e0", "e1"]);
  });

  it("uses the position of the entry inside each category it shows in", async () => {
    const entries = [item("v1", { a: 1, b: 2 }), item("v2", { a: 2, b: 1 })];
    const result = await readLibrary(repository([cat("a", 1), cat("b", 2)], entries), INPUT);
    expect(result.status === "ready" && result.sections.map((section) => ids(section.entries))).toEqual([["v1", "v2"], ["v2", "v1"]]);
  });

  it("hides a category with no visible content", async () => {
    const result = await readLibrary(repository([cat("a", 1), cat("empty", 2)], [item("v1", { a: 1 })]), INPUT);
    expect(result.status === "ready" && result.sections.map((section) => section.category.id)).toEqual(["a"]);
  });
});
