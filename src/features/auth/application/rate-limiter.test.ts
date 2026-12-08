import { describe, expect, it } from "vitest";

import { createRateLimiter } from "./rate-limiter";

describe("createRateLimiter", () => {
  it("allows up to the limit per key within the window, then refuses", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.tryAcquire("a", 0)).toBe(true);
    expect(limiter.tryAcquire("a", 10)).toBe(true);
    expect(limiter.tryAcquire("a", 20)).toBe(false);
    // Another key has its own budget.
    expect(limiter.tryAcquire("b", 20)).toBe(true);
  });

  it("starts over once the window has passed", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.tryAcquire("a", 0)).toBe(true);
    expect(limiter.tryAcquire("a", 999)).toBe(false);
    expect(limiter.tryAcquire("a", 1000)).toBe(true);
  });

  it("keeps memory bounded: past the key cap, expired keys go first, then the oldest", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    expect(limiter.tryAcquire("a", 0)).toBe(true);
    expect(limiter.tryAcquire("b", 500)).toBe(true);
    expect(limiter.tryAcquire("c", 1200)).toBe(true); // "a" expired and is dropped
    expect(limiter.size()).toBe(2);
    expect(limiter.tryAcquire("b", 1300)).toBe(false); // "b" still counted
    expect(limiter.tryAcquire("d", 1300)).toBe(true); // none expired: the oldest ("b") is dropped
    expect(limiter.size()).toBe(2);
  });
});
