// Alert thresholds the staff edit (odd/tasks/e7-check-ins.md S2). The ranges are the table's checks
// on `alert_settings`.

export type AlertSettings = { fatigueThreshold: number; fatigueWeeks: number; inactiveDays: number };
export type AlertSettingsField = keyof AlertSettings;
export type SettingsProblem = "invalid" | "out_of_range";

const RANGES: Record<AlertSettingsField, readonly [number, number]> = {
  fatigueThreshold: [1, 10],
  fatigueWeeks: [1, 12],
  inactiveDays: [1, 365],
};

export const SETTINGS_RANGES = RANGES;

export type ParsedSettings = { ok: true; value: AlertSettings } | { ok: false; errors: Partial<Record<AlertSettingsField, SettingsProblem>> };

export function parseAlertSettings(input: Record<AlertSettingsField, string>): ParsedSettings {
  const value: Partial<AlertSettings> = {};
  const errors: Partial<Record<AlertSettingsField, SettingsProblem>> = {};
  for (const field of Object.keys(RANGES) as AlertSettingsField[]) {
    const text = input[field].trim();
    if (!/^\d+$/.test(text)) {
      errors[field] = "invalid";
      continue;
    }
    const number = Number(text);
    const [min, max] = RANGES[field];
    if (number < min || number > max) errors[field] = "out_of_range";
    else value[field] = number;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: value as AlertSettings };
}
