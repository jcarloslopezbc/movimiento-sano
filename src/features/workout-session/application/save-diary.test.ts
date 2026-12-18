import { describe, expect, it, vi } from "vitest";

import { RefusedWriteError, type WorkoutRepository } from "./ports";
import { saveDiary } from "./save-diary";

function repository(save: WorkoutRepository["saveDiary"]) {
  return { saveDiary: vi.fn(save) } as unknown as WorkoutRepository;
}

// odd/tasks/e14-wix-parity.md S3.
describe("saveDiary", () => {
  it("saves the parsed diary on her session", async () => {
    const repo = repository(async () => undefined);
    expect(await saveDiary(repo, { sessionId: "s-1", input: { feeling: " Bien ", toImprove: "", rpe: "7" } })).toEqual({ status: "saved", diary: { feeling: "Bien", toImprove: null, rpe: 7 } });
    expect(repo.saveDiary).toHaveBeenCalledWith("s-1", { feeling: "Bien", toImprove: null, rpe: 7 });
  });

  it("refuses an invalid diary without writing", async () => {
    const repo = repository(async () => undefined);
    expect(await saveDiary(repo, { sessionId: "s-1", input: { feeling: null, toImprove: null, rpe: "12" } })).toEqual({ status: "invalid" });
    expect(repo.saveDiary).not.toHaveBeenCalled();
  });

  it("tells a refused write from an unavailable one", async () => {
    expect(await saveDiary(repository(async () => { throw new RefusedWriteError("the diary"); }), { sessionId: "s-1", input: { feeling: "a", toImprove: null, rpe: null } })).toEqual({ status: "refused" });
    expect(await saveDiary(repository(async () => { throw new Error("down"); }), { sessionId: "s-1", input: { feeling: "a", toImprove: null, rpe: null } })).toEqual({ status: "unavailable" });
  });
});
