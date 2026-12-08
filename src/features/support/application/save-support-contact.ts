import { parseSupportEmail, parseWhatsappNumber, type SupportContact } from "../domain/support-contact";
import type { SupportContactWriter } from "./ports";

export type SaveSupportContactResult =
  | { status: "saved"; contact: SupportContact }
  | { status: "invalid"; errors: { whatsappNumber?: "invalid"; email?: "invalid" } }
  | { status: "unavailable" };

// Validates the raw form values with the domain parsers (blank clears a value) and stores them.
export async function saveSupportContact(
  writer: SupportContactWriter,
  input: { whatsappNumber: string; email: string },
): Promise<SaveSupportContactResult> {
  const number = parseWhatsappNumber(input.whatsappNumber);
  const email = parseSupportEmail(input.email);
  if (!number.ok || !email.ok) {
    return {
      status: "invalid",
      errors: { ...(number.ok ? {} : { whatsappNumber: "invalid" as const }), ...(email.ok ? {} : { email: "invalid" as const }) },
    };
  }
  const contact = { whatsappNumber: number.value, email: email.value };
  return (await writer.write(contact)) === "ok" ? { status: "saved", contact } : { status: "unavailable" };
}
