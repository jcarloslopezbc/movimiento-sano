import { describe, expect, it } from "vitest";

import { isStaff, parseRole } from "./role";

describe("parseRole", () => {
  it.each(["student", "coach", "admin"])("accepts %s", (role) => {
    expect(parseRole(role)).toBe(role);
  });

  it.each([null, undefined, "", "owner", "Admin", 1])("rejects %s", (value) => {
    expect(parseRole(value)).toBeNull();
  });
});

describe("isStaff", () => {
  it("is true for coach and admin", () => {
    expect(isStaff("coach")).toBe(true);
    expect(isStaff("admin")).toBe(true);
  });

  it("is false for students and for a missing role", () => {
    expect(isStaff("student")).toBe(false);
    expect(isStaff(null)).toBe(false);
  });
});
