import { describe, expect, it } from "vitest";

import { isLastDayOfBlockWeek, PAIN_ZONES, parseCheckIn, scopesFor, shouldPrompt, suggestVideo } from "./check-in";

describe("parseCheckIn", () => {
  it("accepts fatigue, progress and no pain, dropping any zones", () => {
    expect(parseCheckIn({ fatigue: "6", progressed: "yes", pain: "no", painZones: ["Lumbar"], notes: "  buena semana  " })).toEqual({
      ok: true,
      value: { fatigue: 6, progressed: true, pain: false, painZones: [], notes: "buena semana" },
    });
  });

  it("requires at least one zone when there was pain", () => {
    const result = parseCheckIn({ fatigue: "8", progressed: "no", pain: "yes", painZones: [], notes: "" });
    expect(result).toEqual({ ok: false, errors: { painZones: "Elige al menos una zona con dolor." } });
  });

  it("keeps the reported zones in the Stitch order and null notes when empty", () => {
    const result = parseCheckIn({ fatigue: "3", progressed: "no", pain: "yes", painZones: ["Rodilla", "Lumbar"], notes: " " });
    expect(result).toEqual({ ok: true, value: { fatigue: 3, progressed: false, pain: true, painZones: ["Lumbar", "Rodilla"], notes: null } });
  });

  it("requires fatigue 1-10, progress and pain", () => {
    for (const fatigue of [undefined, "", "0", "11", "5.5", "abc"]) {
      const result = parseCheckIn({ fatigue, progressed: "yes", pain: "no" });
      expect(result).toMatchObject({ ok: false, errors: { fatigue: expect.any(String) } });
    }
    expect(parseCheckIn({ fatigue: "5" })).toEqual({
      ok: false,
      errors: { progressed: "Cuéntanos si sentiste progreso.", pain: "Cuéntanos si tuviste dolor." },
    });
  });

  it("rejects zones outside the list", () => {
    expect(parseCheckIn({ fatigue: "5", progressed: "yes", pain: "yes", painZones: ["Codo"] })).toMatchObject({ ok: false, errors: { painZones: expect.any(String) } });
  });

  it("rejects notes over 2000 characters", () => {
    expect(parseCheckIn({ fatigue: "5", progressed: "yes", pain: "no", notes: "x".repeat(2001) })).toMatchObject({ ok: false, errors: { notes: expect.any(String) } });
  });

  it("lists the Stitch zones", () => {
    expect(PAIN_ZONES).toEqual(["Lumbar", "Rodilla", "Cadera", "Suelo pélvico", "Hombro", "Tobillo", "Cuello", "Muñeca"]);
  });
});

describe("scopesFor", () => {
  it("is the weekly check-in, plus the monthly close at the end of week 4", () => {
    expect(scopesFor(1)).toEqual(["week"]);
    expect(scopesFor(3)).toEqual(["week"]);
    expect(scopesFor(4)).toEqual(["week", "month"]);
  });
});

describe("shouldPrompt", () => {
  it("asks when the week is completed or ended, and she has not answered", () => {
    expect(shouldPrompt({ weekCompleted: true, lastDayOfWeek: false, answered: false })).toBe(true);
    expect(shouldPrompt({ weekCompleted: false, lastDayOfWeek: true, answered: false })).toBe(true);
    expect(shouldPrompt({ weekCompleted: false, lastDayOfWeek: false, answered: false })).toBe(false);
    expect(shouldPrompt({ weekCompleted: true, lastDayOfWeek: true, answered: true })).toBe(false);
  });
});

describe("isLastDayOfBlockWeek", () => {
  it("is the seventh day of each 7-day week of the block", () => {
    expect(isLastDayOfBlockWeek("2026-12-01", "2026-12-06")).toBe(false);
    expect(isLastDayOfBlockWeek("2026-12-01", "2026-12-07")).toBe(true);
    expect(isLastDayOfBlockWeek("2026-12-01", "2026-12-14")).toBe(true);
    expect(isLastDayOfBlockWeek("2026-12-01", "2026-12-28")).toBe(true);
    expect(isLastDayOfBlockWeek("2026-12-01", "2026-12-29")).toBe(false);
    expect(isLastDayOfBlockWeek("2026-12-10", "2026-12-01")).toBe(false);
  });
});

describe("suggestVideo", () => {
  const item = (title: string, bodyZones: string[]) => ({ bodyZones, video: { provider: "bunny" as const, providerId: title, libraryId: null, title } });
  const items = [item("Cuello", ["Cuello"]), item("Rodilla y cadera", ["rodilla", "Cadera"]), item("Lumbar", ["Lumbar"])];

  it("is the first library item matching a reported zone, ignoring case and accents", () => {
    expect(suggestVideo(["Lumbar", "Cadera"], items)?.video.title).toBe("Rodilla y cadera");
    expect(suggestVideo(["Suelo pélvico"], [item("Pelvis", ["suelo pelvico"])])?.video.title).toBe("Pelvis");
  });

  it("is null without a match or without zones", () => {
    expect(suggestVideo(["Tobillo"], items)).toBeNull();
    expect(suggestVideo([], items)).toBeNull();
  });
});
