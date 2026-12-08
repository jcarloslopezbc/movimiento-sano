import type { SupportContact } from "../domain/support-contact";

// Writes the single support-contact row (staff only, enforced by RLS).
export interface SupportContactWriter {
  write(contact: SupportContact): Promise<"ok" | "failed">;
}
