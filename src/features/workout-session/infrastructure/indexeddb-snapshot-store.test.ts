import { describe, expect, it } from "vitest";

import { pickRecord } from "./indexeddb-snapshot-store";

// odd/tasks/e20-offline-today.md S8: a shared phone shows only the copy of the student it belongs to.
describe("pickRecord", () => {
  const mine = { userId: "u-1", savedAt: 200 };
  const older = { userId: "u-2", savedAt: 100 };

  it("gives a known user only her own record", () => {
    expect(pickRecord([older, mine], "u-1")).toBe(mine);
    expect(pickRecord([older], "u-1")).toBeNull();
  });

  it("gives the newest record when the user is not known (offline)", () => {
    expect(pickRecord([older, mine], null)).toBe(mine);
    expect(pickRecord([], null)).toBeNull();
  });
});
