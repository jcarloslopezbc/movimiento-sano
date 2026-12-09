import { describe, expect, it } from "vitest";

import { parseEnrollmentEdit, parseManualGrant } from "./enrollment-validation";

const PROGRAM = "00000000-0000-0000-0000-00000000a701";
const TODAY = "2026-12-04";
const BASE = { email: "Ana@Test.local ", programId: PROGRAM, scope: "whole", blockFrom: "", blockTo: "", startsOn: "", endsOn: "", unlockOffset: "" };

describe("parseManualGrant", () => {
  it("grants the whole program from today with no end and no drip override by default", () => {
    expect(parseManualGrant(BASE, TODAY)).toEqual({
      ok: true,
      value: { email: "ana@test.local", programId: PROGRAM, blockFrom: null, blockTo: null, startsOn: TODAY, endsOn: null, unlockOffset: 0 },
    });
  });

  it("accepts a block range, an end date and an offset", () => {
    const result = parseManualGrant({ ...BASE, scope: "range", blockFrom: "3", blockTo: "6", startsOn: "2026-12-10", endsOn: "2027-06-10", unlockOffset: "-2" }, TODAY);
    expect(result).toEqual({
      ok: true,
      value: { email: "ana@test.local", programId: PROGRAM, blockFrom: 3, blockTo: 6, startsOn: "2026-12-10", endsOn: "2027-06-10", unlockOffset: -2 },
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

  it("rejects offsets outside -11 to 11 and non-integers", () => {
    for (const unlockOffset of ["12", "-12", "1.5", "x"]) {
      expect(parseManualGrant({ ...BASE, unlockOffset }, TODAY)).toMatchObject({ ok: false, errors: { unlockOffset: expect.any(String) } });
    }
    expect(parseManualGrant({ ...BASE, unlockOffset: "11" }, TODAY)).toMatchObject({ ok: true });
    expect(parseManualGrant({ ...BASE, unlockOffset: "-11" }, TODAY)).toMatchObject({ ok: true });
  });

  it("rejects impossible dates and an end before the start", () => {
    expect(parseManualGrant({ ...BASE, startsOn: "2026-02-31" }, TODAY)).toMatchObject({ ok: false, errors: { startsOn: expect.any(String) } });
    expect(parseManualGrant({ ...BASE, endsOn: "2026-12-03" }, TODAY)).toMatchObject({ ok: false, errors: { endsOn: expect.any(String) } });
    expect(parseManualGrant({ ...BASE, endsOn: TODAY }, TODAY)).toMatchObject({ ok: true });
  });
});

describe("parseEnrollmentEdit", () => {
  const edit = { status: "paused", endsOn: "", unlockOffset: "3" };

  it("accepts a status, an optional end and an offset", () => {
    expect(parseEnrollmentEdit(edit, "2026-12-01")).toEqual({ ok: true, value: { status: "paused", endsOn: null, unlockOffset: 3 } });
  });

  it("accepts every enrollment status and refuses others", () => {
    for (const status of ["pending", "active", "paused", "expired", "refunded"]) {
      expect(parseEnrollmentEdit({ ...edit, status }, "2026-12-01")).toMatchObject({ ok: true });
    }
    expect(parseEnrollmentEdit({ ...edit, status: "deleted" }, "2026-12-01")).toMatchObject({ ok: false, errors: { status: expect.any(String) } });
  });

  it("keeps the offset within -11 and 11 and the end on or after the start", () => {
    expect(parseEnrollmentEdit({ ...edit, unlockOffset: "12" }, "2026-12-01")).toMatchObject({ ok: false, errors: { unlockOffset: expect.any(String) } });
    expect(parseEnrollmentEdit({ ...edit, endsOn: "2026-11-30" }, "2026-12-01")).toMatchObject({ ok: false, errors: { endsOn: expect.any(String) } });
  });
});
