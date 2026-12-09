import { describe, expect, it, vi } from "vitest";

import { answerReview } from "./answer-review";
import type { ReviewAnswerMailer, ReviewAnswerRepository } from "./ports";

function fakes(result: "ok" | "not_submitted" = "ok", email: string | null = "ana@correo.com") {
  const repository: ReviewAnswerRepository = {
    answer: vi.fn(async () => result),
    recipient: vi.fn(async () => (email ? { email, exercise: "Remo" } : null)),
  };
  const mailer: ReviewAnswerMailer = { sendAnswerReady: vi.fn(async () => {}) };
  return { repository, mailer };
}

describe("answerReview", () => {
  it("stores the trimmed answer and emails the student that it is ready", async () => {
    const deps = fakes();
    expect(await answerReview(deps, { reviewId: "r1", answer: "  Baja más lento.  " })).toEqual({ status: "answered", emailed: true });
    expect(deps.repository.answer).toHaveBeenCalledWith("r1", "Baja más lento.");
    expect(deps.mailer.sendAnswerReady).toHaveBeenCalledWith({ to: "ana@correo.com", reviewId: "r1", exercise: "Remo" });
  });

  it("refuses a blank or too long answer and stores nothing", async () => {
    const deps = fakes();
    expect(await answerReview(deps, { reviewId: "r1", answer: "   " })).toEqual({ status: "invalid" });
    expect(await answerReview(deps, { reviewId: "r1", answer: "a".repeat(4001) })).toEqual({ status: "invalid" });
    expect(deps.repository.answer).not.toHaveBeenCalled();
  });

  it("refuses a review that is not waiting for an answer, and sends no email", async () => {
    const deps = fakes("not_submitted");
    expect(await answerReview(deps, { reviewId: "r1", answer: "Bien" })).toEqual({ status: "not_submitted" });
    expect(deps.mailer.sendAnswerReady).not.toHaveBeenCalled();
  });

  it("keeps the answer when the email cannot be sent or email is not configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = fakes();
    vi.mocked(failing.mailer.sendAnswerReady).mockRejectedValue(new Error("resend down"));
    expect(await answerReview(failing, { reviewId: "r1", answer: "Bien" })).toEqual({ status: "answered", emailed: false });
    expect(await answerReview({ ...fakes(), mailer: null }, { reviewId: "r1", answer: "Bien" })).toEqual({ status: "answered", emailed: false });
  });

  it("reports storage being unavailable instead of failing, and sends no email", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = fakes();
    vi.mocked(deps.repository.answer).mockRejectedValue(new Error("db down"));
    expect(await answerReview(deps, { reviewId: "r1", answer: "Bien" })).toEqual({ status: "unavailable" });
    expect(deps.mailer.sendAnswerReady).not.toHaveBeenCalled();
  });
});
