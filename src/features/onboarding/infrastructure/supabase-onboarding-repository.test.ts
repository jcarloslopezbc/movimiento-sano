import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createSupabaseOnboardingRepository } = await import("./supabase-onboarding-repository");
const { AlreadyAnsweredError } = await import("../application/ports");

const ANSWERS = {
  goal: "strength",
  environment: "gym",
  level: "basic",
  postpartumStatus: "no",
  conditions: ["Rodilla"],
  legalVersion: "draft-2026-12-04",
} as const;

function clientInserting(error: { code: string; message: string } | null) {
  const insert = vi.fn(async () => ({ error }));
  return { client: { from: () => ({ insert }) } as unknown as SupabaseClient, insert };
}

describe("saveAnswers", () => {
  it("inserts her answers with the database column names", async () => {
    const { client, insert } = clientInserting(null);
    await createSupabaseOnboardingRepository(client).saveAnswers("user-1", { ...ANSWERS, conditions: [...ANSWERS.conditions] });
    expect(insert).toHaveBeenCalledWith({
      user_id: "user-1",
      goal: "strength",
      environment: "gym",
      level: "basic",
      postpartum_status: "no",
      conditions: ["Rodilla"],
      legal_version: "draft-2026-12-04",
    });
  });

  it("maps a duplicate row to AlreadyAnsweredError and other errors to a plain error", async () => {
    const duplicate = createSupabaseOnboardingRepository(clientInserting({ code: "23505", message: "duplicate" }).client);
    await expect(duplicate.saveAnswers("user-1", { ...ANSWERS, conditions: [] })).rejects.toBeInstanceOf(AlreadyAnsweredError);
    const failing = createSupabaseOnboardingRepository(clientInserting({ code: "42501", message: "denied" }).client);
    await expect(failing.saveAnswers("user-1", { ...ANSWERS, conditions: [] })).rejects.toThrow("Could not save the onboarding answers: denied");
  });
});
