import { describe, expect, it } from "vitest";

import { formatDuration, parseVideoSearch } from "./video";

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [65, "1:05"],
    [330, "5:30"],
    [3725, "1:02:05"],
  ])("shows %i seconds as %s", (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it("shows nothing for an unknown length", () => {
    expect(formatDuration(null)).toBe("");
  });
});

describe("parseVideoSearch", () => {
  it("trims the text and reads the page", () => {
    expect(parseVideoSearch("  glúteo ", "3")).toEqual({ query: "glúteo", page: 3 });
  });

  it("starts on page 1 when the page is missing or not a whole number above 0", () => {
    expect(parseVideoSearch("", undefined)).toEqual({ query: "", page: 1 });
    expect(parseVideoSearch("", "0")).toEqual({ query: "", page: 1 });
    expect(parseVideoSearch("", "2.5")).toEqual({ query: "", page: 1 });
  });

  it("keeps at most 100 characters of text", () => {
    expect(parseVideoSearch("a".repeat(150), "1").query).toHaveLength(100);
  });
});
