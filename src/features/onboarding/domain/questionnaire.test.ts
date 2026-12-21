import { describe, expect, it } from "vitest";

import { CONDITIONS, LEGAL_VERSION, needsOnboarding, parseOnboardingAnswers, type OnboardingInput } from "./questionnaire";

const COMPLETE: OnboardingInput = {
  goal: "fat_loss",
  environment: "home",
  level: "basic",
  postpartumStatus: "under_6_months",
  conditions: ["Dolor lumbar", "Rodilla"],
  acceptDisclaimer: "on",
  acceptPrivacy: "on",
};

describe("parseOnboardingAnswers", () => {
  it("accepts a complete questionnaire with the current legal version", () => {
    expect(parseOnboardingAnswers(COMPLETE)).toEqual({
      ok: true,
      value: {
        goal: "fat_loss",
        environment: "home",
        level: "basic",
        postpartumStatus: "under_6_months",
        conditions: ["Dolor lumbar", "Rodilla"],
        legalVersion: LEGAL_VERSION,
      },
    });
  });

  it("accepts no conditions and drops repeated ones", () => {
    expect(parseOnboardingAnswers({ ...COMPLETE, conditions: [] })).toMatchObject({ ok: true, value: { conditions: [] } });
    expect(parseOnboardingAnswers({ ...COMPLETE, conditions: ["Tobillo", "Tobillo"] })).toMatchObject({
      ok: true,
      value: { conditions: ["Tobillo"] },
    });
  });

  it("asks for every required answer and both acceptances, one message per field", () => {
    const result = parseOnboardingAnswers({
      goal: "",
      environment: "",
      level: "",
      postpartumStatus: "",
      conditions: [],
      acceptDisclaimer: "",
      acceptPrivacy: "",
    });
    expect(result).toEqual({
      ok: false,
      errors: {
        goal: "Elige tu objetivo.",
        environment: "Elige dónde entrenas.",
        level: "Elige tu nivel.",
        postpartumStatus: "Elige una opción.",
        acceptDisclaimer: "Acepta el deslinde de responsabilidad para continuar.",
        acceptPrivacy: "Acepta el aviso de privacidad para continuar.",
      },
    });
  });

  it("refuses values outside the lists", () => {
    const result = parseOnboardingAnswers({ ...COMPLETE, goal: "bulk", level: "pro", conditions: ["Migraña"] });
    expect(result).toEqual({
      ok: false,
      errors: { goal: "Elige tu objetivo.", level: "Elige tu nivel.", conditions: "Elige solo opciones de la lista." },
    });
  });

  it("offers the nine library conditions", () => {
    expect(CONDITIONS).toEqual([
      "Dolor de espalda",
      "Dolor lumbar",
      "Fascitis plantar",
      "Hipercifosis",
      "Mano y muñeca",
      "Rodilla",
      "SX piramidal",
      "Tobillo",
      "Valgo de rodilla",
    ]);
  });
});

describe("needsOnboarding", () => {
  it("is due only for a student with an enrollment and no answers", () => {
    expect(needsOnboarding({ isStaff: false, hasEnrollment: true, hasAnswers: false })).toBe(true);
    expect(needsOnboarding({ isStaff: false, hasEnrollment: false, hasAnswers: false })).toBe(false);
    expect(needsOnboarding({ isStaff: false, hasEnrollment: true, hasAnswers: true })).toBe(false);
    expect(needsOnboarding({ isStaff: true, hasEnrollment: true, hasAnswers: false })).toBe(false);
  });
});
