import { describe, expect, it } from "vitest";

import { filterLibrary, filterOptions, formatDuration, LEVEL_LABELS, type LibraryEntry, type LibraryExercise, type LibraryVideoItem } from "./library";

const video = { provider: "bunny", providerId: "v", libraryId: null, durationSeconds: null, thumbnailFileName: null } as const;
function entry(id: string, overrides: Partial<LibraryVideoItem> = {}): LibraryVideoItem {
  return { kind: "video", id, categoryIds: ["mob"], positions: { mob: 1 }, level: null, bodyZones: [], conditions: [], whenToUseMd: null, video: { ...video, title: `Video ${id}` }, ...overrides };
}
function exercise(id: string, overrides: Partial<LibraryExercise> = {}): LibraryExercise {
  return { kind: "exercise", id, categoryIds: ["mob"], positions: { mob: 1 }, name: `Ejercicio ${id}`, cuesMd: null, muscleGroups: [], equipment: [], video: { ...video, title: `Demo ${id}` }, ...overrides };
}

const A = entry("a", { categoryIds: ["ter"], level: "basic", bodyZones: ["Lumbar"], conditions: ["Posparto"], video: { ...video, title: "Descarga lumbar" } });
const B = entry("b", { categoryIds: ["hip"], level: "basic", bodyZones: ["Suelo pélvico"], conditions: ["Posparto"], whenToUseMd: "En ayunas" });
const C = entry("c", { categoryIds: ["mob"], level: "intermediate", bodyZones: ["Cadera"], video: { ...video, title: "Cadera 90-90" } });
const X = exercise("x", { categoryIds: ["mob", "ter"], name: "Puente de glúteo" });
const ITEMS: LibraryEntry[] = [A, B, C];
const NONE = { categoryId: null, level: null, zone: null, condition: null, query: "" };

describe("labels", () => {
  it("uses the Spanish names of the coach CMS for levels", () => {
    expect(LEVEL_LABELS).toEqual({ basic: "Básico", intermediate: "Intermedio", advanced: "Avanzado" });
  });
});

describe("filterLibrary", () => {
  it("keeps everything without filters", () => {
    expect(filterLibrary(ITEMS, NONE)).toEqual(ITEMS);
  });

  it("filters videos by category, level, zone and condition together", () => {
    expect(filterLibrary(ITEMS, { ...NONE, categoryId: "mob" })).toEqual([C]);
    expect(filterLibrary(ITEMS, { ...NONE, level: "basic" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, zone: "Lumbar" })).toEqual([A]);
    expect(filterLibrary(ITEMS, { ...NONE, condition: "Posparto" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, level: "basic", condition: "Posparto", zone: "Suelo pélvico" })).toEqual([B]);
  });

  it("matches a video in every category it belongs to", () => {
    const both = entry("both", { categoryIds: ["mob", "ter"] });
    expect(filterLibrary([both, B], { ...NONE, categoryId: "ter" })).toEqual([both]);
  });

  it("searches video titles, zones, conditions and when-to-use ignoring case and accents", () => {
    expect(filterLibrary(ITEMS, { ...NONE, query: "DESCARGA" })).toEqual([A]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "pelvico" })).toEqual([B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "posparto" })).toEqual([A, B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "ayunas" })).toEqual([B]);
    expect(filterLibrary(ITEMS, { ...NONE, query: "  " })).toEqual(ITEMS);
  });

  it("keeps exercises while no level, zone or condition filter is active", () => {
    expect(filterLibrary([...ITEMS, X], NONE)).toEqual([...ITEMS, X]);
    expect(filterLibrary([...ITEMS, X], { ...NONE, categoryId: "ter" })).toEqual([A, X]);
  });

  it("hides exercises while a level, zone or condition filter is active", () => {
    expect(filterLibrary([A, X], { ...NONE, level: "basic" })).toEqual([A]);
    expect(filterLibrary([A, X], { ...NONE, zone: "Lumbar" })).toEqual([A]);
    expect(filterLibrary([A, X], { ...NONE, condition: "Posparto" })).toEqual([A]);
  });

  it("searches an exercise by its name, ignoring case and accents", () => {
    expect(filterLibrary([A, X], { ...NONE, query: "PUENTE DE GLUTEO" })).toEqual([X]);
    expect(filterLibrary([A, X], { ...NONE, query: "descarga" })).toEqual([A]);
    expect(filterLibrary([A, X], { ...NONE, query: "inexistente" })).toEqual([]);
  });
});

describe("filterOptions", () => {
  it("lists the levels, zones and conditions present in videos, without repeats", () => {
    expect(filterOptions([...ITEMS, X])).toEqual({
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
