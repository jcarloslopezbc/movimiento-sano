// The time zones a student can pick (the Stitch design's cities) and their friendly names.

export type TimezoneOption = { value: string; label: string };

export const TIMEZONE_OPTIONS: readonly TimezoneOption[] = [
  { value: "America/Mexico_City", label: "Ciudad de México (GMT-6)" },
  { value: "America/Monterrey", label: "Monterrey (GMT-6)" },
  { value: "America/Tijuana", label: "Tijuana (GMT-8)" },
  { value: "America/Cancun", label: "Cancún (GMT-5)" },
];

const CITIES: Record<string, string> = {
  "America/Mexico_City": "Ciudad de México",
  "America/Monterrey": "Monterrey",
  "America/Tijuana": "Tijuana",
  "America/Cancun": "Cancún",
};

// An unknown zone shows its IANA name rather than a guess.
export function timezoneLabel(timezone: string): string {
  return CITIES[timezone] ?? timezone;
}

// The options of the edit form: the supported ones plus the stored zone when it is not among them,
// so saving the form never changes it silently.
export function allowedTimezones(stored: string): TimezoneOption[] {
  const options = [...TIMEZONE_OPTIONS];
  if (stored && !options.some((option) => option.value === stored)) {
    options.push({ value: stored, label: stored });
  }
  return options;
}
