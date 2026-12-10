import { describe, expect, it, vi } from "vitest";

import { chooseProgram, type MyProgramsRepository } from "./choose-program";

function repository(overrides: Partial<MyProgramsRepository> = {}): MyProgramsRepository {
  return {
    list: vi.fn(async () => []),
    start: vi.fn(async () => "chosen" as const),
    select: vi.fn(async () => "chosen" as const),
    ...overrides,
  };
}

describe("chooseProgram", () => {
  it("starts a program she has not started yet", async () => {
    const repo = repository();
    expect(await chooseProgram(repo, { programId: "p-1", enrollmentId: null })).toBe("chosen");
    expect(repo.start).toHaveBeenCalledWith("p-1");
    expect(repo.select).not.toHaveBeenCalled();
  });

  it("continues an enrollment she already has", async () => {
    const repo = repository();
    expect(await chooseProgram(repo, { programId: "p-1", enrollmentId: "e-1" })).toBe("chosen");
    expect(repo.select).toHaveBeenCalledWith("e-1");
    expect(repo.start).not.toHaveBeenCalled();
  });

  it("starts the program when the enrollment she saw has ended meanwhile", async () => {
    const repo = repository({ select: vi.fn(async () => "refused" as const) });
    expect(await chooseProgram(repo, { programId: "p-1", enrollmentId: "e-1" })).toBe("chosen");
    expect(repo.start).toHaveBeenCalledWith("p-1");
  });

  it("is refused when her membership no longer includes the program", async () => {
    const repo = repository({ start: vi.fn(async () => "refused" as const) });
    expect(await chooseProgram(repo, { programId: "p-1", enrollmentId: null })).toBe("refused");
  });

  it("is refused without a program", async () => {
    const repo = repository();
    expect(await chooseProgram(repo, { programId: "", enrollmentId: null })).toBe("refused");
    expect(repo.start).not.toHaveBeenCalled();
  });
});
