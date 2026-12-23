import { describe, expect, it } from "vitest";

import {
  audienceLabel,
  DEFAULT_URL,
  formatBroadcastDate,
  parseCdmxDatetimeLocal,
  textLength,
  validateBroadcast,
  validateSchedule,
} from "./broadcast";

const PROGRAM_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";

const good = { title: "Clase especial", body: "Este sábado la clase empieza a las 9.", url: "", audience: { kind: "all" } as unknown };

// The problems of a draft that does not pass ({} when it does).
function broadcastErrors(input: { title: string; body: string; url: string; audience: unknown }): Record<string, string> {
  const result = validateBroadcast(input);
  return result.ok ? {} : result.errors;
}

describe("validateBroadcast", () => {
  it("accepts a draft and fills the default deep link", () => {
    expect(validateBroadcast(good)).toEqual({
      ok: true,
      value: { title: "Clase especial", body: "Este sábado la clase empieza a las 9.", url: DEFAULT_URL, audience: { kind: "all" } },
    });
  });

  it("trims the copy", () => {
    expect(validateBroadcast({ ...good, title: "  Clase  ", body: "  Hola  ", url: " /app/hoy " })).toEqual({
      ok: true,
      value: { title: "Clase", body: "Hola", url: "/app/hoy", audience: { kind: "all" } },
    });
  });

  it("asks for a title and a body", () => {
    expect(validateBroadcast({ ...good, title: "   ", body: "" })).toEqual({ ok: false, errors: { title: "required", body: "required" } });
  });

  it("caps the title at 60 and the body at 160 characters, like the database", () => {
    expect(broadcastErrors({ ...good, title: "x".repeat(61) }).title).toBe("too_long");
    expect(broadcastErrors({ ...good, body: "x".repeat(161) }).body).toBe("too_long");
    expect(validateBroadcast({ ...good, title: "x".repeat(60), body: "x".repeat(160) }).ok).toBe(true);
  });

  it("keeps an /app path and refuses anything else", () => {
    expect(validateBroadcast({ ...good, url: "/app/avisos" }).ok).toBe(true);
    expect(validateBroadcast({ ...good, url: "/app" }).ok).toBe(true);
    expect(broadcastErrors({ ...good, url: "/apphola" }).url).toBe("invalid");
    expect(broadcastErrors({ ...good, url: "https://ejemplo.com/app" }).url).toBe("invalid");
    expect(broadcastErrors({ ...good, url: `/app/${"x".repeat(296)}` }).url).toBe("too_long");
  });

  it("accepts every audience kind with its parameter", () => {
    for (const kind of ["all", "not_started", "finished", "membership_expiring"]) {
      expect(validateBroadcast({ ...good, audience: { kind } })).toEqual({
        ok: true,
        value: expect.objectContaining({ audience: { kind } }),
      });
    }
    expect(validateBroadcast({ ...good, audience: { kind: "program", program_id: PROGRAM_ID } })).toEqual({
      ok: true,
      value: expect.objectContaining({ audience: { kind: "program", program_id: PROGRAM_ID } }),
    });
    expect(validateBroadcast({ ...good, audience: { kind: "inactive", days: "7" } })).toEqual({
      ok: true,
      value: expect.objectContaining({ audience: { kind: "inactive", days: 7 } }),
    });
    expect(validateBroadcast({ ...good, audience: { kind: "student", user_id: USER_ID } })).toEqual({
      ok: true,
      value: expect.objectContaining({ audience: { kind: "student", user_id: USER_ID } }),
    });
  });

  it("refuses an audience without its parameter, with a malformed one or unknown", () => {
    expect(broadcastErrors({ ...good, audience: { kind: "program" } }).audience).toBe("required");
    expect(broadcastErrors({ ...good, audience: { kind: "program", program_id: "nope" } }).audience).toBe("invalid");
    expect(broadcastErrors({ ...good, audience: { kind: "inactive" } }).audience).toBe("required");
    expect(broadcastErrors({ ...good, audience: { kind: "inactive", days: "0" } }).audience).toBe("out_of_range");
    expect(broadcastErrors({ ...good, audience: { kind: "inactive", days: "366" } }).audience).toBe("out_of_range");
    expect(broadcastErrors({ ...good, audience: { kind: "inactive", days: "2.5" } }).audience).toBe("invalid");
    expect(broadcastErrors({ ...good, audience: { kind: "student" } }).audience).toBe("required");
    expect(broadcastErrors({ ...good, audience: { kind: "student", user_id: "nope" } }).audience).toBe("invalid");
    expect(broadcastErrors({ ...good, audience: { kind: "todos" } }).audience).toBe("invalid");
    expect(broadcastErrors({ ...good, audience: null }).audience).toBe("invalid");
    expect(broadcastErrors({ ...good, audience: "all" }).audience).toBe("invalid");
  });
});

describe("audienceLabel", () => {
  it("labels every kind in Spanish", () => {
    expect(audienceLabel({ kind: "all" })).toBe("Todas las alumnas");
    expect(audienceLabel({ kind: "not_started" })).toBe("Alumnas que aún no inician");
    expect(audienceLabel({ kind: "finished" })).toBe("Alumnas que terminaron");
    expect(audienceLabel({ kind: "inactive", days: 12 })).toBe("Sin entrenar hace 12 días");
    expect(audienceLabel({ kind: "inactive", days: 1 })).toBe("Sin entrenar hace 1 día");
    expect(audienceLabel({ kind: "membership_expiring" })).toBe("Membresía por vencer");
  });

  it("names the program and the student when the caller can resolve them, and falls back when not", () => {
    expect(audienceLabel({ kind: "program", program_id: PROGRAM_ID }, { programTitles: new Map([[PROGRAM_ID, "Movilidad 40"]]) })).toBe(
      "Programa: Movilidad 40",
    );
    expect(audienceLabel({ kind: "program", program_id: PROGRAM_ID })).toBe("Programa");
    expect(audienceLabel({ kind: "student", user_id: USER_ID }, { studentNames: new Map([[USER_ID, "ana@correo.com"]]) })).toBe(
      "Una alumna: ana@correo.com",
    );
    expect(audienceLabel({ kind: "student", user_id: USER_ID })).toBe("Una alumna");
  });
});

describe("parseCdmxDatetimeLocal", () => {
  it("reads a datetime-local value as Mexico City wall clock (UTC-6 all year)", () => {
    expect(parseCdmxDatetimeLocal("2027-01-15T09:00")?.toISOString()).toBe("2027-01-15T15:00:00.000Z");
    expect(parseCdmxDatetimeLocal("2027-06-15T12:00")?.toISOString()).toBe("2027-06-15T18:00:00.000Z");
  });

  it("refuses anything that is not a real wall-clock value", () => {
    for (const bad of ["", "2027-01-15", "2027-01-15T09", "2027-02-30T09:00", "2027-01-15T24:00", "2027-13-01T09:00", "abc"]) {
      expect(parseCdmxDatetimeLocal(bad)).toBeNull();
    }
  });
});

describe("validateSchedule", () => {
  // 09:00 Mexico City on 2027-01-15.
  const now = new Date("2027-01-15T15:00:00.000Z");

  it("sends now at the current instant, ignoring any programmed value", () => {
    expect(validateSchedule("now", "", now)).toEqual({ ok: true, scheduledAt: now });
    expect(validateSchedule("now", "2020-01-01T09:00", now)).toEqual({ ok: true, scheduledAt: now });
  });

  it("reads the programmed wall clock", () => {
    expect(validateSchedule("later", "2027-01-20T09:00", now)).toEqual({ ok: true, scheduledAt: new Date("2027-01-20T15:00:00.000Z") });
  });

  it("refuses an empty, malformed or past programmed time", () => {
    expect(validateSchedule("later", "", now)).toEqual({ ok: false, problem: "required" });
    expect(validateSchedule("later", "nope", now)).toEqual({ ok: false, problem: "invalid" });
    expect(validateSchedule("later", "2027-01-15T08:59", now)).toEqual({ ok: false, problem: "past" });
    expect(validateSchedule("later", "2020-01-01T09:00", now)).toEqual({ ok: false, problem: "past" });
  });
});

describe("textLength", () => {
  it("counts characters like the database, not UTF-16 units", () => {
    expect(textLength("aé")).toBe(2);
    expect(textLength("😀")).toBe(1);
    expect("😀".length).toBe(2);
  });
});

describe("formatBroadcastDate", () => {
  it("formats in Spanish on Mexico City time", () => {
    expect(formatBroadcastDate("2027-01-15T15:00:00.000Z")).toContain("15 de enero de 2027");
    expect(formatBroadcastDate("2027-01-15T15:00:00.000Z")).toMatch(/9:00/);
    expect(formatBroadcastDate(new Date("2027-01-15T03:00:00.000Z"))).toContain("14 de enero de 2027");
  });
});
