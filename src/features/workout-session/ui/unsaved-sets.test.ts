import { describe, expect, it, vi } from "vitest";

import { createUnsavedSets } from "./unsaved-sets";

// Rows she typed into and has not saved yet: a reload on reconnect would lose them.
describe("createUnsavedSets", () => {
  it("counts each typed row once until it is saved or leaves the screen", () => {
    const unsaved = createUnsavedSets();
    unsaved.mark("x-1:1", true);
    unsaved.mark("x-1:1", true);
    unsaved.mark("x-1:2", true);
    expect(unsaved.count()).toBe(2);
    unsaved.mark("x-1:1", false);
    expect(unsaved.count()).toBe(1);
    unsaved.mark("x-1:2", false);
    expect(unsaved.count()).toBe(0);
  });

  it("tells its listeners when the count changes, and stops when they leave", () => {
    const unsaved = createUnsavedSets();
    const listener = vi.fn();
    const leave = unsaved.subscribe(listener);
    unsaved.mark("x-1:1", true);
    unsaved.mark("x-1:1", true);
    expect(listener).toHaveBeenCalledTimes(1);
    leave();
    unsaved.mark("x-1:1", false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
