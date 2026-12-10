import { describe, expect, it } from "vitest";

import { actionLabel, type MembershipProgram } from "./my-programs";

const program: MembershipProgram = {
  programId: "p-1",
  title: "Core Sano",
  planTitle: "Total",
  membershipEndsOn: "2027-01-08",
  enrollmentId: null,
  enrollmentStartsOn: null,
};

describe("actionLabel", () => {
  it("offers to start a program she has not started", () => {
    expect(actionLabel(program)).toBe("Empezar");
  });

  it("offers to continue a program she has started", () => {
    expect(actionLabel({ ...program, enrollmentId: "e-1", enrollmentStartsOn: "2026-12-09" })).toBe("Continuar");
  });
});
