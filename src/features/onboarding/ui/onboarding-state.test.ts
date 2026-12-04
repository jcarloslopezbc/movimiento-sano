import { describe, expect, it } from "vitest";

import { readOnboardingInput } from "./onboarding-state";

describe("readOnboardingInput", () => {
  it("reads single choices, every checked condition and the acceptance boxes", () => {
    const form = new FormData();
    form.set("goal", "recomposition");
    form.set("environment", "gym");
    form.set("level", "advanced");
    form.set("postpartumStatus", "over_6_months");
    form.append("conditions", "Rodilla");
    form.append("conditions", "Tobillo");
    form.set("acceptDisclaimer", "on");
    expect(readOnboardingInput(form)).toEqual({
      goal: "recomposition",
      environment: "gym",
      level: "advanced",
      postpartumStatus: "over_6_months",
      conditions: ["Rodilla", "Tobillo"],
      acceptDisclaimer: "on",
      acceptPrivacy: "",
    });
  });
});
