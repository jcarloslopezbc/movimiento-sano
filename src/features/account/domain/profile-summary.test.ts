import { describe, expect, it } from "vitest";

import { activeProfileLabel, initialsOf } from "./profile-summary";

describe("activeProfileLabel", () => {
  it("joins the environment and level labels", () => {
    expect(activeProfileLabel({ environment: "gym", level: "intermediate" })).toBe("Gimnasio · Intermedio");
    expect(activeProfileLabel({ environment: "home", level: "basic" })).toBe("Casa · Básico");
    expect(activeProfileLabel({ environment: "gym", level: "advanced" })).toBe("Gimnasio · Avanzado");
  });

  it("is hidden without answers", () => {
    expect(activeProfileLabel(null)).toBeNull();
  });

  it("skips a value it does not know instead of showing it raw", () => {
    expect(activeProfileLabel({ environment: "gym", level: "other" })).toBe("Gimnasio");
    expect(activeProfileLabel({ environment: "x", level: "y" })).toBeNull();
  });
});

describe("initialsOf", () => {
  it("uses the first letters of the first two words, in capitals", () => {
    expect(initialsOf("ana lópez ruiz")).toBe("AL");
    expect(initialsOf("Ana")).toBe("A");
  });

  it("falls back to the first letter of the email", () => {
    expect(initialsOf("", "mar@correo.com")).toBe("M");
    expect(initialsOf("  ", "")).toBe("?");
  });
});
