import { describe, expect, it } from "vitest";

import { formatLongDate } from "./long-date";

describe("formatLongDate", () => {
  it("writes the weekday, day, month and year in Mexican Spanish", () => {
    expect(formatLongDate("2027-01-15")).toBe("viernes 15 de enero de 2027");
    expect(formatLongDate("2026-12-31")).toBe("jueves 31 de diciembre de 2026");
  });
});
