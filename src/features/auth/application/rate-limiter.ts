// Fixed-window counter per key (here: the visitor's IP), kept in this server's memory. It resets
// on restart and is per instance: enough to slow a script down, not a distributed limit.
export type RateLimiter = {
  // Counts one attempt for `key` and says whether it is allowed.
  tryAcquire(key: string, now?: number): boolean;
  size(): number;
};

export function createRateLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  // Insertion order = window start order, so the first entry is the oldest.
  const windows = new Map<string, { start: number; count: number }>();

  function makeRoom(now: number) {
    for (const [key, window] of windows) {
      if (now - window.start >= windowMs) windows.delete(key);
    }
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value;
      if (oldest === undefined) break;
      windows.delete(oldest);
    }
  }

  return {
    tryAcquire(key, now = Date.now()) {
      const current = windows.get(key);
      if (current && now - current.start < windowMs) {
        if (current.count >= limit) return false;
        current.count += 1;
        return true;
      }
      if (current) windows.delete(key);
      if (windows.size >= maxKeys) makeRoom(now);
      windows.set(key, { start: now, count: 1 });
      return true;
    },
    size: () => windows.size,
  };
}
