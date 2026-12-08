import { describe, expect, it } from "vitest";

import { guardRoute } from "./route-guard";

describe("guardRoute", () => {
  it.each(["/app", "/app/cuenta", "/admin", "/admin/contenido"])("sends a signed-out visitor of %s to login", (path) => {
    expect(guardRoute({ pathname: path, search: "", signedIn: false })).toBe(
      `/login?next=${encodeURIComponent(path)}`,
    );
  });

  it("keeps the query of the protected page in next", () => {
    expect(guardRoute({ pathname: "/app/cuenta", search: "?tab=2", signedIn: false })).toBe(
      "/login?next=%2Fapp%2Fcuenta%3Ftab%3D2",
    );
  });

  it("does not treat look-alike paths as protected", () => {
    expect(guardRoute({ pathname: "/administrar", search: "", signedIn: false })).toBeNull();
  });

  it("lets a signed-in user reach the admin area (the page checks the role)", () => {
    expect(guardRoute({ pathname: "/admin", search: "", signedIn: true })).toBeNull();
  });

  it("lets a signed-in student into the app", () => {
    expect(guardRoute({ pathname: "/app/cuenta", search: "", signedIn: true })).toBeNull();
  });

  it("sends a signed-in student from login to the app", () => {
    expect(guardRoute({ pathname: "/login", search: "", signedIn: true })).toBe("/app");
  });

  it("sends a signed-in student from sign-up to the app", () => {
    expect(guardRoute({ pathname: "/registro", search: "", signedIn: true })).toBe("/app");
  });

  it("honors a safe next path when a signed-in student opens login", () => {
    expect(
      guardRoute({ pathname: "/login", search: "?next=%2Fapp%2Fcuenta", signedIn: true }),
    ).toBe("/app/cuenta");
  });

  it.each(["/", "/login", "/registro", "/~offline", "/application", "/apps"])(
    "leaves public page %s alone for signed-out visitors",
    (path) => {
      expect(guardRoute({ pathname: path, search: "", signedIn: false })).toBeNull();
    },
  );
});
