import { describe, expect, it } from "vitest";

import { refusedState } from "./login-state";

const TYPED = { email: "ana@correo.com", name: "Ana" };

describe("refusedState", () => {
  it("keeps each refused action on its own step with what she typed", () => {
    expect(refusedState("sign-up", TYPED, "e")).toEqual({ step: "signup", name: "Ana", email: "ana@correo.com", error: "e" });
    expect(refusedState("resend", TYPED, "e")).toEqual({ step: "code", email: "ana@correo.com", error: "e" });
    expect(refusedState("password-sign-in", TYPED, "e")).toEqual({ step: "password", email: "ana@correo.com", error: "e" });
    expect(refusedState("send", TYPED, "e")).toEqual({ step: "email", email: "ana@correo.com", error: "e" });
  });
});
