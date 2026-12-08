import { whatsappLink, type SupportContact } from "@/features/support/domain/support-contact";

export type SupportActions = { whatsappHref: string | null; emailHref: string | null };

// The links of the "Ayuda y soporte" card; null when nothing is configured (card hidden).
export function supportActions(contact: SupportContact): SupportActions | null {
  const whatsappHref = whatsappLink(contact.whatsappNumber);
  const emailHref = contact.email ? `mailto:${contact.email}` : null;
  return whatsappHref || emailHref ? { whatsappHref, emailHref } : null;
}
