import { describe, expect, it, vi } from "vitest";

import { LEGAL_VERSION, type OnboardingInput } from "../domain/questionnaire";
import { AlreadyAnsweredError, type OnboardingRepository } from "./ports";
import { submitOnboarding } from "./submit-onboarding";

const INPUT: OnboardingInput = {
  goal: "strength",
  environment: "gym",
  level: "intermediate",
  postpartumStatus: "no",
  conditions: ["Tobillo"],
  acceptDisclaimer: "on",
  acceptPrivacy: "on",
};

function repository(saveAnswers: OnboardingRepository["saveAnswers"] = vi.fn(async () => {})): OnboardingRepository {
  return { readStatus: vi.fn(async () => ({ hasEnrollment: true, hasAnswers: false })), saveAnswers };
}

describe("submitOnboarding", () => {
  it("saves her parsed answers with the current legal version", async () => {
    const repo = repository();
    await expect(submitOnboarding({ repository: repo }, { userId: "user-1", input: INPUT })).resolves.toEqual({ status: "saved" });
    expect(repo.saveAnswers).toHaveBeenCalledWith("user-1", {
      goal: "strength",
      environment: "gym",
      level: "intermediate",
      postpartumStatus: "no",
      conditions: ["Tobillo"],
      legalVersion: LEGAL_VERSION,
    });
  });

  it("returns the field errors and saves nothing when an answer is missing", async () => {
    const repo = repository();
    const result = await submitOnboarding({ repository: repo }, { userId: "user-1", input: { ...INPUT, acceptPrivacy: "" } });
    expect(result).toEqual({ status: "invalid", errors: { acceptPrivacy: "Acepta el aviso de privacidad para continuar." } });
    expect(repo.saveAnswers).not.toHaveBeenCalled();
  });

  it("refuses without a session", async () => {
    const repo = repository();
    await expect(submitOnboarding({ repository: repo }, { userId: null, input: INPUT })).resolves.toEqual({ status: "unauthenticated" });
    expect(repo.saveAnswers).not.toHaveBeenCalled();
  });

  it("treats answering twice as done", async () => {
    const repo = repository(vi.fn(async () => Promise.reject(new AlreadyAnsweredError())));
    await expect(submitOnboarding({ repository: repo }, { userId: "user-1", input: INPUT })).resolves.toEqual({ status: "saved" });
  });

  it("reports a storage failure as unavailable", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const repo = repository(vi.fn(async () => Promise.reject(new Error("down"))));
    await expect(submitOnboarding({ repository: repo }, { userId: "user-1", input: INPUT })).resolves.toEqual({ status: "unavailable" });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
