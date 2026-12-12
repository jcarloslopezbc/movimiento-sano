import { describe, expect, it } from "vitest";

import { offlineFallbackFor } from "./offline-fallback";

// odd/tasks/e20-offline-today.md S3, S5: without a connection Today opens from the phone; any other page
// shows the offline page.
describe("offlineFallbackFor", () => {
  const document = (url: string) => ({ destination: "document", url: `https://app.example${url}` });

  it("opens Today from the phone for Today, with or without a day", () => {
    expect(offlineFallbackFor(document("/app"))).toBe("/~hoy");
    expect(offlineFallbackFor(document("/app?dia=2&modo=casa"))).toBe("/~hoy");
    expect(offlineFallbackFor(document("/app/"))).toBe("/~hoy");
  });

  it("shows the offline page for every other page", () => {
    for (const path of ["/app/progreso", "/app/check-in", "/app/today-snapshot", "/apps", "/applesauce", "/", "/login"]) expect(offlineFallbackFor(document(path))).toBe("/~offline");
  });

  it("has no fallback for what is not a page", () => {
    expect(offlineFallbackFor({ destination: "image", url: "https://app.example/app" })).toBeNull();
    expect(offlineFallbackFor({ destination: "", url: "https://app.example/app" })).toBeNull();
  });
});
