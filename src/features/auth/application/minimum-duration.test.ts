import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withMinimumDuration } from "./minimum-duration";

describe("withMinimumDuration", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits until the minimum when the work finishes early", async () => {
    let settled = false;
    const result = withMinimumDuration(500, Promise.resolve("done")).then((value) => {
      settled = true;
      return value;
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe("done");
  });

  it("does not add time when the work takes longer than the minimum", async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve("slow"), 800));
    const result = withMinimumDuration(500, slow);

    await vi.advanceTimersByTimeAsync(800);
    await expect(result).resolves.toBe("slow");
  });

  it("also waits before reporting a failure", async () => {
    let settled = false;
    const result = withMinimumDuration(500, Promise.reject(new Error("down"))).catch((error) => {
      settled = true;
      throw error;
    });
    result.catch(() => {});

    await vi.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).rejects.toThrow("down");
  });
});
