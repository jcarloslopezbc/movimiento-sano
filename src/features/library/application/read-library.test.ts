import { describe, expect, it, vi } from "vitest";

import type { LibraryEntry } from "../domain/library";
import type { LibraryRepository } from "./ports";
import { readLibrary } from "./read-library";

const video = { provider: "bunny", providerId: "v", libraryId: null, durationSeconds: null, thumbnailFileName: null } as const;
const entry = (id: string, category: LibraryEntry["category"], position: number): LibraryEntry => ({
  id, category, level: null, bodyZones: [], conditions: [], whenToUseMd: null, position, video: { ...video, title: id },
});

function repository(overrides: Partial<LibraryRepository> = {}): LibraryRepository {
  return { hasActiveEnrollment: vi.fn(async () => true), items: vi.fn(async () => []), ...overrides };
}

describe("readLibrary", () => {
  it("says there is no enrollment and reads no items", async () => {
    const repo = repository({ hasActiveEnrollment: vi.fn(async () => false) });
    expect(await readLibrary(repo, { userId: "u-1", today: "2027-01-04" })).toEqual({ status: "no_enrollment" });
    expect(repo.items).not.toHaveBeenCalled();
    expect(repo.hasActiveEnrollment).toHaveBeenCalledWith("u-1", "2027-01-04");
  });

  it("orders items by category, then position", async () => {
    const items = [entry("t1", "therapeutic", 1), entry("m2", "mobility", 2), entry("h1", "hypopressive", 1), entry("m1", "mobility", 1)];
    const result = await readLibrary(repository({ items: vi.fn(async () => items) }), { userId: "u-1", today: "2027-01-04" });
    expect(result).toEqual({ status: "ready", items: [items[2], items[3], items[1], items[0]] });
  });
});
