import { describe, expect, it } from "vitest";

import { CATEGORY_LABELS, filterLibrary, filterOptions, formatDuration, LEVEL_LABELS, type LibraryEntry } from "./library";

const video = { provider: "bunny", providerId: "v", libraryId: null, durationSeconds: null, thumbnailFileName: null } as const;
function entry(id: string, overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return { id, category: "mobility", level: null, bodyZones: [], conditions: [], whenToUseMd: null, position: 1, video: { ...video, title: `Video ${id}` }, ...overrides };
}

const A = entry("a", { category: "therapeutic", level: "basic", bodyZones: ["Lumbar"], conditions: ["Posparto"], position: 2, video: { ...video, title: "Descarga lumbar" } });
const B = entry("b", { category: "hypopressive", level: "basic", bodyZones: ["Suelo pélvico"], conditions: ["Posparto"], whenToUseMd: "En ayunas" });
const C = entry("c", { category: "mobility", level: "intermediate", bodyZones: ["Cadera"], video: { ...video, title: "Cadera 90-90" } });
const ITEMS = [A, B, C];
const NONE = { category: null, level: null, zone: null, condition: null, query: "" };

describe("labels", () => {
  it("uses the Spanish names of the coach CMS", () => {
    expect(CATEGORY_LABELS).toEqual({
      hypopressive: "Hipopresivos",
      mobility: "Movilidad articular",
      core_girdle: "Faja abdominal y suelo pélvico",
      therapeutic: "Terapéuticos",
    });
    expect(LEVEL_LABELS).toEqual({ basic: "Básico", intermediate: "Intermedio", advanced: "Avanzado" });
  });
});

describe("filterLibrary", () => {
  it("keeps everything without filters", () => {
    expect(filterLibrary(ITEMS, NONE)).toEqual(ITEMS);
  });

  it("filters by category, level, zone and condition together", () => {
    expect(filterLibrary(ITEMS, { ...NONE, category: "mobility" })).toEqual([C]);
    expect(filterLibrary(ITEMS, { ...NONE, level: "basic" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, zone: "Lumbar" })).toEqual([A]);
    expect(filterLibrary(ITEMS, { ...NONE, condition: "Posparto" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, level: "basic", condition: "Posparto", zone: "Suelo pélvico" })).toEqual([B]);
  });

  it("searches title, zones, conditions and when-to-use ignoring case and accents", () => {
    expect(filterLibrary(ITEMS, { ...NONE, query: "DESCARGA" })).toEqual([A]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "pelvico" })).toEqual([B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "posparto" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "ayunas" })).toEqual([B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "  " })).toEqual(ITEMS);
  });
});

describe("filterOptions", () => {
  it("lists the levels, zones and conditions present, without repeats", () => {
    expect(filterOptions(ITEMS)).toEqual({
      levels: ["basic", "intermediate"],
      zones: ["Cadera", "Lumbar", "Suelo pélvico"],
      conditions: ["Posparto"],
    });
  });
});

describe("formatDuration", () => {
  it("rounds up to minutes and hides unknown durations", () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
    expect(formatDuration(45)).toBe("1 min");
    expect(formatDuration(900)).toBe("15 min");
    expect(formatDuration(3660)).toBe("61 min");
  });
});
