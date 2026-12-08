// Support contact shown to students on the account screen (odd/tasks/e13-account-screen.md S5),
// configured by staff in the admin. Pure helpers, no I/O.

export type Parsed<T> = { ok: true; value: T } | { ok: false };

export type SupportContact = { whatsappNumber: string | null; email: string | null };

// E.164 allows up to 15 digits; 8 is the shortest real international number.
const WHATSAPP_DIGITS = /^\d{8,15}$/;
// No "?", "&", ",", "%", "#" or "/": they would add headers or parameters to the mailto: link.
const EMAIL_PATTERN = /^[^\s@?&,%#/]+@[^\s@?&,%#/]+\.[^\s@?&,%#/]+$/;

// "+52 1 55 1234-5678" → "5215512345678": spaces, dashes, dots, parentheses and a leading "+" are
// dropped; anything else (letters) is refused. Blank means "no WhatsApp".
export function parseWhatsappNumber(raw: string): Parsed<string | null> {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (/[^\d\s\-().+]/.test(trimmed)) return { ok: false };
  const digits = trimmed.replace(/\D/g, "");
  return WHATSAPP_DIGITS.test(digits) ? { ok: true, value: digits } : { ok: false };
}

// The click-to-chat link (https://faq.whatsapp.com/5913398998672934): digits only, country code
// first, no "+".
export function whatsappLink(number: string | null): string | null {
  return number && WHATSAPP_DIGITS.test(number) ? `https://wa.me/${number}` : null;
}

export function parseSupportEmail(raw: string): Parsed<string | null> {
  const value = raw.trim().toLowerCase();
  if (!value) return { ok: true, value: null };
  return EMAIL_PATTERN.test(value) && value.length <= 254 ? { ok: true, value } : { ok: false };
}
