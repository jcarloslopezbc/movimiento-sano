import { describe, expect, it } from "vitest";

import { parseEnrollmentEdit, parseManualGrant, parsePosition } from "./enrollment-validation";

const PROGRAM = "00000000-0000-0000-0000-00000000a701";
const TODAY = "2026-12-04";
const BASE = { email: "Ana@Test.local ", programId: PROGRAM, scope: "whole", blockFrom: "", blockTo: "", startsOn: "", endsOn: "" };

describe("parseManualGrant", () => {
  it("grants the whole program from today with no end by default", () => {
    expect(parseManualGrant(BASE, TODAY)).toEqual({
      ok: true,
      value: { email: "ana@test.local", programId: PROGRAM, blockFrom: null, blockTo: null, startsOn: TODAY, endsOn: null },
    });
  });

  it("accepts a block range, an end date and an offset", () => {
    const result = parseManualGrant({ ...BASE, scope: "range", blockFrom: "3", blockTo: "6", startsOn: "2026-12-10", endsOn: "2027-06-10" }, TODAY);
    expect(result).toEqual({
      ok: true,
      value: { email: "ana@test.local", programId: PROGRAM, blockFrom: 3, blockTo: 6, startsOn: "2026-12-10", endsOn: "2027-06-10" },
    });
  });

  it("ignores range fields when the whole program is chosen", () => {
    expect(parseManualGrant({ ...BASE, blockFrom: "99", blockTo: "x" }, TODAY)).toMatchObject({ ok: true, value: { blockFrom: null, blockTo: null } });
  });

  it("requires a valid email and a program", () => {
    const result = parseManualGrant({ ...BASE, email: "no-email", programId: "" }, TODAY);
    expect(result).toMatchObject({ ok: false, errors: { email: expect.any(String), programId: expect.any(String) } });
  });

  it("accepts blocks past 12: the program has no ceiling", () => {
    expect(parseManualGrant({ ...BASE, scope: "range", blockFrom: "13", blockTo: "14" }, TODAY)).toMatchObject({ ok: true, value: { blockFrom: 13, blockTo: 14 } });
  });

  it("rejects ranges below block 1 or reversed, and missing ends", () => {
    const ranges: [string, string][] = [["0", "3"], ["1", "0"], ["5", "4"], ["", "4"], ["2", ""], ["a", "3"]];
    for (const [blockFrom, blockTo] of ranges) {
      expect(parseManualGrant({ ...BASE, scope: "range", blockFrom, blockTo }, TODAY)).toMatchObject({ ok: false });
    }
  });

  it("rejects impossible dates and an end before the start", () => {
    expect(parseManualGrant({ ...BASE, startsOn: "2026-02-31" }, TODAY)).toMatchObject({ ok: false, errors: { startsOn: expect.any(String) } });
    expect(parseManualGrant({ ...BASE, endsOn: "2026-12-03" }, TODAY)).toMatchObject({ ok: false, errors: { endsOn: expect.any(String) } });
    expect(parseManualGrant({ ...BASE, endsOn: TODAY }, TODAY)).toMatchObject({ ok: true });
  });
});

describe("parseEnrollmentEdit", () => {
  const edit = { status: "paused", endsOn: "" };

  it("accepts a status and an optional end", () => {
    expect(parseEnrollmentEdit(edit, "2026-12-01")).toEqual({ ok: true, value: { status: "paused", endsOn: null } });
  });

  it("accepts every enrollment status and refuses others", () => {
    for (const status of ["pending", "active", "paused", "expired", "refunded"]) {
      expect(parseEnrollmentEdit({ ...edit, status }, "2026-12-01")).toMatchObject({ ok: true });
    }
    expect(parseEnrollmentEdit({ ...edit, status: "deleted" }, "2026-12-01")).toMatchObject({ ok: false, errors: { status: expect.any(String) } });
  });

  it("keeps the end on or after the start", () => {
    expect(parseEnrollmentEdit({ ...edit, endsOn: "2026-11-30" }, "2026-12-01")).toMatchObject({ ok: false, errors: { endsOn: expect.any(String) } });
  });
});

// odd/tasks/e21-week-by-completion.md S7: "Mover a bloque X · semana Y" within the enrollment's blocks.
describe("parsePosition", () => {
  // odd/tasks/e24-block-length.md S2/S6: the coach picks any week of an 8-week block.
  it("accepts weeks 1-8 of an 8-week program and refuses week 9", () => {
    expect(parsePosition({ block: "2", week: "8" }, { first: 2, last: 4 }, 8)).toEqual({ ok: true, value: { blockPosition: 2, weekInBlock: 8 } });
    expect(parsePosition({ block: "2", week: "9" }, { first: 2, last: 4 }, 8)).toEqual({ ok: false, errors: { week: "Elige una semana del 1 al 8." } });
  });

  it("accepts a block of the enrollment and a week 1-4", () => {
    expect(parsePosition({ block: "3", week: "2" }, { first: 2, last: 4 }, 4)).toEqual({ ok: true, value: { blockPosition: 3, weekInBlock: 2 } });
    expect(parsePosition({ block: "4", week: "4" }, { first: 2, last: 4 }, 4)).toEqual({ ok: true, value: { blockPosition: 4, weekInBlock: 4 } });
  });

  it("refuses a block outside the enrollment and weeks outside 1-4", () => {
    for (const block of ["1", "5", "x", "", "2.5"]) {
      expect(parsePosition({ block, week: "1" }, { first: 2, last: 4 }, 4)).toMatchObject({ ok: false, errors: { block: expect.any(String) } });
    }
    for (const week of ["0", "5", "", "x"]) {
      expect(parsePosition({ block: "2", week }, { first: 2, last: 4 }, 4)).toMatchObject({ ok: false, errors: { week: expect.any(String) } });
    }
  });
});
