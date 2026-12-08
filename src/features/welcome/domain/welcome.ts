// Program welcome (odd/tasks/e14-wix-parity.md S2), after the Wix "INTRODUCCIÓN" step: a welcome
// text and video and a "lo que necesitas" equipment list with optional product links (https only).

export type Equipment = { name: string; url: string | null };
export type EquipmentItem = Equipment & { id: string };
export type Welcome<V = { title: string }> = { welcomeMd: string | null; video: V | null; equipment: EquipmentItem[] | Equipment[] };

export const NAME_MAX = 80;
export const URL_MAX = 500;
export const WELCOME_TEXT_MAX = 4000;
const HTTPS = /^https:\/\/\S+$/;

export type EquipmentErrors = { name?: true; url?: true };

export function parseEquipment(input: { name: unknown; url: unknown }): { status: "ok"; value: Equipment } | { status: "invalid"; errors: EquipmentErrors } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const url = typeof input.url === "string" ? input.url.trim() : "";
  const errors: EquipmentErrors = {};
  if (name.length < 1 || name.length > NAME_MAX) errors.name = true;
  if (url !== "" && (!HTTPS.test(url) || url.length > URL_MAX || !URL.canParse(url))) errors.url = true;
  if (errors.name || errors.url) return { status: "invalid", errors };
  return { status: "ok", value: { name, url: url === "" ? null : url } };
}

// The welcome text trimmed; null when blank; undefined when too long.
export function parseWelcomeText(raw: unknown): string | null | undefined {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text.length > WELCOME_TEXT_MAX) return undefined;
  return text === "" ? null : text;
}

export function hasWelcome(welcome: Welcome<unknown>): boolean {
  return welcome.welcomeMd !== null || welcome.video !== null || welcome.equipment.length > 0;
}
