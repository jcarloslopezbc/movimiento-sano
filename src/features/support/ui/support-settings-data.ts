import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";

import type { SupportContact } from "../domain/support-contact";
import { loadSupportContact } from "./support-data";

// What /admin/soporte shows, always after the staff check.
export async function loadSupportSettingsPage(): Promise<SupportContact> {
  await requireStaff();
  return loadSupportContact();
}
