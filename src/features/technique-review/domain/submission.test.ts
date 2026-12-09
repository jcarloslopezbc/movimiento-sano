import { describe, expect, it } from "vitest";

import { MAX_VIDEO_BYTES, parseSubmission } from "./submission";

describe("parseSubmission", () => {
  it("trims the exercise and keeps an optional note", () => {
    expect(parseSubmission({ exercise: "  Sentadilla búlgara ", note: "  Me duele la rodilla " })).toEqual({
      ok: true,
      value: { exercise: "Sentadilla búlgara", note: "Me duele la rodilla" },
    });
    expect(parseSubmission({ exercise: "Peso muerto", note: "  " })).toEqual({ ok: true, value: { exercise: "Peso muerto", note: null } });
  });

  it("requires the exercise, up to 200 characters", () => {
    expect(parseSubmission({ exercise: "   ", note: "" })).toEqual({ ok: false, errors: { exercise: "invalid" } });
    expect(parseSubmission({ exercise: "a".repeat(201), note: "" })).toEqual({ ok: false, errors: { exercise: "invalid" } });
  });

  it("limits the note to 1000 characters", () => {
    expect(parseSubmission({ exercise: "Remo", note: "a".repeat(1001) })).toEqual({ ok: false, errors: { note: "invalid" } });
  });

  it("caps a video at 500 MB", () => {
    expect(MAX_VIDEO_BYTES).toBe(500 * 1024 * 1024);
  });
});
