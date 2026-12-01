import { vi } from "vitest";

import type { ContentRepository, WriteOutcome } from "./ports";

// In-memory stand-in for use case tests: every write succeeds unless overridden.
export function fakeRepository(overrides: Partial<ContentRepository> = {}): ContentRepository {
  const created = async () => ({ status: "ok", value: "new-id" }) as WriteOutcome<string>;
  const done = async () => ({ status: "ok", value: undefined }) as WriteOutcome;
  return {
    listPrograms: vi.fn(async () => []),
    getProgramOutline: vi.fn(async () => null),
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
    registerVideo: vi.fn(created),
    setDayVideo: vi.fn(created),
    setExerciseVideo: vi.fn(created),
    ...overrides,
  };
}
