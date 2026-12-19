import { vi } from "vitest";

import type { LibraryVideo } from "../domain/video";
import type { ContentRepository, VideoLibrary, WriteOutcome } from "./ports";

// In-memory stand-in for use case tests: every write succeeds unless overridden.
export function fakeRepository(overrides: Partial<ContentRepository> = {}): ContentRepository {
  const created = async () => ({ status: "ok", value: "new-id" }) as WriteOutcome<string>;
  const done = async () => ({ status: "ok", value: undefined }) as WriteOutcome;
  return {
    listPrograms: vi.fn(async () => []),
    getProgramOutline: vi.fn(async () => null),
    getWeeksPerBlockOfBlock: vi.fn(async () => 4),
    saveProgram: vi.fn(created),
    saveBlock: vi.fn(created),
    saveWeek: vi.fn(created),
    deleteProgram: vi.fn(done),
    deleteBlock: vi.fn(done),
    deleteWeek: vi.fn(done),
    setBlockOrder: vi.fn(done),
    listTemplates: vi.fn(async () => []),
    getTemplate: vi.fn(async () => null),
    saveTemplate: vi.fn(created),
    saveDay: vi.fn(created),
    saveBlockMapping: vi.fn(created),
    deleteTemplate: vi.fn(done),
    deleteDay: vi.fn(done),
    deleteBlockMapping: vi.fn(done),
    listExercises: vi.fn(async () => []),
    getExercise: vi.fn(async () => null),
    saveExercise: vi.fn(created),
    deleteExercise: vi.fn(done),
    setExerciseLibraryCategories: vi.fn(done),
    registerVideo: vi.fn(created),
    setDayVideo: vi.fn(created),
    setExerciseVideo: vi.fn(created),
    setProgramWelcomeVideo: vi.fn(created),
    listLibraryCategories: vi.fn(async () => []),
    saveLibraryCategory: vi.fn(created),
    deleteLibraryCategory: vi.fn(done),
    setLibraryCategoryOrder: vi.fn(done),
    listLibraryItems: vi.fn(async () => []),
    getLibraryItem: vi.fn(async () => null),
    createLibraryItem: vi.fn(created),
    updateLibraryItem: vi.fn(created),
    deleteLibraryItem: vi.fn(done),
    setLibraryItemVideo: vi.fn(created),
    setLibraryItemCategories: vi.fn(done),
    setLibraryOrder: vi.fn(done),
    listLibraryExercises: vi.fn(async () => []),
    setLibraryExerciseOrder: vi.fn(done),
    listDayExercises: vi.fn(async () => []),
    saveDayExercise: vi.fn(created),
    deleteDayExercise: vi.fn(done),
    setDayExerciseOrder: vi.fn(done),
    listOffers: vi.fn(async () => []),
    saveOffer: vi.fn(created),
    deleteOffer: vi.fn(done),
    ...overrides,
  };
}

export const GUID = "eb1c4f77-0cda-46be-b47d-1118ad7c2ffe";
export const ready: LibraryVideo = { guid: GUID, title: "Pierna día 1", durationSeconds: 330, ready: true, thumbnailFileName: "thumbnail_a1.jpg" };

// Bunny library stand-in: finds `ready` unless overridden.
export function fakeLibrary(overrides: Partial<VideoLibrary> = {}): VideoLibrary {
  return {
    libraryId: "79941",
    search: vi.fn(async (): ReturnType<VideoLibrary["search"]> => ({ status: "ok", videos: [ready], hasMore: false })),
    get: vi.fn(async (): ReturnType<VideoLibrary["get"]> => ({ status: "ok", video: ready })),
    ...overrides,
  };
}
