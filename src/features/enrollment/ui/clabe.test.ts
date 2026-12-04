import { describe, expect, it } from "vitest";

import { groupClabe } from "./clabe";

describe("groupClabe", () => {
  it("shows the 18 digits in groups of four, the last two on their own", () => {
    expect(groupClabe("012180001234567891")).toBe("0121 8000 1234 5678 91");
  });

  it("leaves a value that is not 18 digits as it is", () => {
    expect(groupClabe("0121 8000")).toBe("0121 8000");
    expect(groupClabe("")).toBe("");
  });
});
