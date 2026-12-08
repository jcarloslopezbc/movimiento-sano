import { describe, expect, it } from "vitest";

import { allowedTimezones, timezoneLabel, TIMEZONE_OPTIONS } from "./timezone";

describe("timezoneLabel", () => {
  it("shows the friendly city of the four supported zones", () => {
    expect(timezoneLabel("America/Mexico_City")).toBe("Ciudad de México");
    expect(timezoneLabel("America/Monterrey")).toBe("Monterrey");
    expect(timezoneLabel("America/Tijuana")).toBe("Tijuana");
    expect(timezoneLabel("America/Cancun")).toBe("Cancún");
  });

  it("falls back to the IANA name of an unknown zone", () => {
    expect(timezoneLabel("America/Bogota")).toBe("America/Bogota");
  });
});

describe("allowedTimezones", () => {
  it("offers exactly the design options, with their offsets", () => {
    expect(TIMEZONE_OPTIONS.map((option) => option.label)).toEqual([
      "Ciudad de México (GMT-6)",
      "Monterrey (GMT-6)",
      "Tijuana (GMT-8)",
      "Cancún (GMT-5)",
    ]);
    expect(allowedTimezones("America/Tijuana").map((option) => option.value)).toEqual([
      "America/Mexico_City",
      "America/Monterrey",
      "America/Tijuana",
      "America/Cancun",
    ]);
  });

  it("keeps a stored zone outside the list as an extra option", () => {
    const options = allowedTimezones("America/Bogota");
    expect(options).toHaveLength(5);
    expect(options[4]).toEqual({ value: "America/Bogota", label: "America/Bogota" });
  });
});
