import { describe, expect, it } from "vitest";

import { reviewBadge, type StudentReview } from "./review";

const BASE: StudentReview = {
  id: "r1",
  status: "awaiting_upload",
  paidAt: "2026-12-08T18:00:00Z",
  exercise: null,
  submittedAt: null,
  dueAt: null,
  answer: null,
  answeredAt: null,
};

describe("reviewBadge", () => {
  it("asks for the video while a paid review has none", () => {
    expect(reviewBadge(BASE)).toEqual({ label: "Falta tu video", tone: "default" });
  });

  it("shows a submitted review as in review", () => {
    expect(reviewBadge({ ...BASE, status: "submitted" })).toEqual({ label: "En revisión", tone: "muted" });
  });

  it("shows an answered review", () => {
    expect(reviewBadge({ ...BASE, status: "answered" })).toEqual({ label: "Respondida", tone: "success" });
  });
});
