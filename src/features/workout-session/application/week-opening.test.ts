import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment } from "../domain/workout";
import { readWeekOpening } from "./week-opening";

const ENROLLMENT = { id: "e-1", programId: "p-1" } as ActiveEnrollment;

describe("readWeekOpening", () => {
  it("says the week she would move to is not open, with its number in the block", async () => {
    const repo = { activeEnrollment: vi.fn(async () => ENROLLMENT), weekPublished: vi.fn(async () => false) };
    expect(await readWeekOpening(repo, { userId: "u-1", today: "2026-12-01", to: { blockPosition: 1, weekInBlock: 2 } })).toEqual({ open: false, weekInBlock: 2 });
    expect(repo.weekPublished).toHaveBeenCalledWith("p-1", 1, 2);
  });

  it("lets her move into a published week as before", async () => {
    const repo = { activeEnrollment: vi.fn(async () => ENROLLMENT), weekPublished: vi.fn(async () => true) };
    expect(await readWeekOpening(repo, { userId: "u-1", today: "2026-12-01", to: { blockPosition: 2, weekInBlock: 1 } })).toEqual({ open: true });
  });
});
