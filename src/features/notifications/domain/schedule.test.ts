import { describe, expect, it } from "vitest";

import { cdmxDayStart, cdmxLocal, isQuietTime, nextSendTime } from "./schedule";

// Mexico City is UTC-6: 15:00Z is 09:00 local, 03:00Z next day is 21:00 local.
const at = (iso: string) => new Date(iso);

describe("quiet hours (America/Mexico_City)", () => {
  it("reads the local clock of Mexico City, not UTC", () => {
    expect(cdmxLocal(at("2026-12-22T15:00:00Z"))).toMatchObject({ year: 2026, month: 12, day: 22, hour: 9, minute: 0 });
    expect(cdmxLocal(at("2026-12-22T03:00:00Z"))).toMatchObject({ day: 21, hour: 21 });
  });

  it("is quiet from 21:00 to 07:59 local and open from 08:00 to 20:59", () => {
    expect(isQuietTime(at("2026-12-22T02:59:00Z"))).toBe(false); // 20:59 local
    expect(isQuietTime(at("2026-12-22T03:00:00Z"))).toBe(true); // 21:00 local
    expect(isQuietTime(at("2026-12-22T07:59:00Z"))).toBe(true); // 01:59 local
    expect(isQuietTime(at("2026-12-22T13:59:00Z"))).toBe(true); // 07:59 local
    expect(isQuietTime(at("2026-12-22T14:00:00Z"))).toBe(false); // 08:00 local
  });

  it("holds a regular student notice until 08:00 the same morning", () => {
    const next = nextSendTime(at("2026-12-22T11:00:00Z"), "student", "normal"); // 05:00 local
    expect(next.toISOString()).toBe("2026-12-22T14:00:00.000Z"); // 08:00 local
  });

  it("holds a regular student notice until 08:00 the next day after 21:00", () => {
    const next = nextSendTime(at("2026-12-22T03:30:00Z"), "student", "normal"); // 21:30 local
    expect(next.toISOString()).toBe("2026-12-22T14:00:00.000Z");
  });

  it("sends a regular student notice right away inside the day", () => {
    const now = at("2026-12-22T18:00:00Z"); // 12:00 local
    expect(nextSendTime(now, "student", "normal").toISOString()).toBe(now.toISOString());
  });

  it("never holds what the student caused herself nor anything for the staff", () => {
    const night = at("2026-12-22T05:00:00Z"); // 23:00 local
    expect(nextSendTime(night, "student", "urgent").toISOString()).toBe(night.toISOString());
    expect(nextSendTime(night, "staff", "normal").toISOString()).toBe(night.toISOString());
    expect(nextSendTime(night, "staff", "urgent").toISOString()).toBe(night.toISOString());
  });

  it("starts the daily cap at midnight in Mexico City", () => {
    expect(cdmxDayStart(at("2026-12-22T17:00:00Z")).toISOString()).toBe("2026-12-22T06:00:00.000Z");
    expect(cdmxDayStart(at("2026-12-22T03:00:00Z")).toISOString()).toBe("2026-12-21T06:00:00.000Z");
  });
});
