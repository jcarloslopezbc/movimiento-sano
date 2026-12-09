import { describe, expect, it } from "vitest";

import { isOverdue, reviewBadge, reviewStage, type StudentReview } from "./review";

const BASE: StudentReview = {
  id: "r1",
  status: "awaiting_upload",
  paidAt: "2026-12-08T18:00:00Z",
  exercise: null,
  submittedAt: null,
  dueAt: null,
  answer: null,
  answeredAt: null,
  video: null,
};

const NOW = new Date("2026-12-10T16:00:00Z");
const SUBMITTED: StudentReview = { ...BASE, status: "submitted", exercise: "Remo", submittedAt: "2026-12-07T16:00:00Z", dueAt: "2026-12-10T16:00:01Z" };

describe("reviewStage", () => {
  it("follows the review from payment to answer", () => {
    expect(reviewStage(BASE, NOW)).toBe("awaiting_upload");
    expect(reviewStage(SUBMITTED, NOW)).toBe("in_review");
    expect(reviewStage({ ...SUBMITTED, status: "answered" }, NOW)).toBe("answered");
  });

  it("says the review is still in process once the deadline passed without an answer (S6)", () => {
    expect(reviewStage({ ...SUBMITTED, dueAt: "2026-12-10T16:00:00Z" }, NOW)).toBe("in_process");
  });
});

describe("reviewBadge", () => {
  it("asks for the video while a paid review has none", () => {
    expect(reviewBadge(BASE, NOW)).toEqual({ label: "Falta tu video", tone: "default" });
  });

  it("shows a submitted review as in review", () => {
    expect(reviewBadge(SUBMITTED, NOW)).toEqual({ label: "En revisión", tone: "muted" });
  });

  it("shows a late review as still in process", () => {
    expect(reviewBadge({ ...SUBMITTED, dueAt: "2026-12-09T16:00:00Z" }, NOW)).toEqual({ label: "Sigue en proceso", tone: "warning" });
  });

  it("shows an answered review", () => {
    expect(reviewBadge({ ...BASE, status: "answered" }, NOW)).toEqual({ label: "Respondida", tone: "success" });
  });
});

describe("isOverdue", () => {
  it("marks an unanswered review whose deadline passed", () => {
    expect(isOverdue({ dueAt: "2026-12-10T16:00:00Z", answeredAt: null }, NOW)).toBe(true);
    expect(isOverdue({ dueAt: "2026-12-10T16:00:01Z", answeredAt: null }, NOW)).toBe(false);
    expect(isOverdue({ dueAt: "2026-12-09T16:00:00Z", answeredAt: "2026-12-10T10:00:00Z" }, NOW)).toBe(false);
  });
});
