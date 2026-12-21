import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

// What /admin/pagos reads, always after the staff check (RLS lets staff read every payment).

export type PaymentRow = {
  id: string;
  provider: "stripe" | "transfer";
  reference: string;
  status: "pending" | "paid" | "failed" | "unfulfilled";
  amountMxn: number;
  createdAt: string;
  student: string;
  program: string;
  offer: string;
};

export type TransferSettingsRow = { transferEnabled: boolean; clabe: string; bank: string; recipient: string };

type RawPayment = {
  id: string;
  provider: PaymentRow["provider"];
  provider_session_id: string;
  status: PaymentRow["status"];
  amount_mxn: number | string;
  created_at: string;
  user_id: string | null;
  email: string | null;
  programs: { title: string } | null;
  program_offers: { title: string } | null;
};

const RECENT_LIMIT = 50;

// Emails of a list of users through the staff-only lookup; a deleted account has none.
export async function readEmails(ids: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  if (ids.length === 0) return emails;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("user_emails", { ids: [...new Set(ids)] });
  if (error) throw new Error(`Could not read emails: ${error.message}`, { cause: error });
  for (const row of (data ?? []) as { user_id: string; email: string }[]) emails.set(row.user_id, row.email);
  return emails;
}

// How many transfers wait for the coach and how much they add up to (the dashboard KPI). Same filter as
// the pending list of /admin/pagos. The caller has passed the staff check.
export async function readPendingTransferTotals(): Promise<{ count: number; totalMxn: number }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("payments").select("amount_mxn").eq("provider", "transfer").eq("status", "pending");
  if (error) throw new Error(`Could not read pending transfers: ${error.message}`, { cause: error });
  return { count: data.length, totalMxn: data.reduce((sum, row) => sum + Number(row.amount_mxn), 0) };
}

// One payment row for the coach: her student by email, or — for a guest payment (a transfer or a
// card purchase made on the landing before any account, odd/tasks/app-launch-sale.md T6) — the
// buyer email she paid with, labelled as an accountless guest so the coach knows whom to email.
export function toPaymentRow(row: RawPayment, emails: Map<string, string>): PaymentRow {
  return {
    id: row.id,
    provider: row.provider,
    reference: row.provider_session_id,
    status: row.status,
    amountMxn: Number(row.amount_mxn),
    createdAt: row.created_at,
    student: row.user_id
      ? (emails.get(row.user_id) ?? row.user_id)
      : row.email
        ? `${row.email} (Invitada sin cuenta)`
        : "Cuenta borrada",
    program: row.programs?.title ?? "Programa",
    offer: row.program_offers?.title ?? "Oferta borrada",
  };
}

export async function loadPaymentsPage(): Promise<{ settings: TransferSettingsRow; pending: PaymentRow[]; recent: PaymentRow[] }> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const columns = "id, provider, provider_session_id, status, amount_mxn, created_at, user_id, email, programs(title), program_offers(title)";
  const [settings, pending, recent] = await Promise.all([
    supabase.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").single(),
    supabase.from("payments").select(columns).eq("provider", "transfer").eq("status", "pending").order("created_at"),
    supabase.from("payments").select(columns).order("created_at", { ascending: false }).limit(RECENT_LIMIT),
  ]);
  if (settings.error) throw new Error(`Could not read transfer settings: ${settings.error.message}`, { cause: settings.error });
  if (pending.error) throw new Error(`Could not read pending transfers: ${pending.error.message}`, { cause: pending.error });
  if (recent.error) throw new Error(`Could not read payments: ${recent.error.message}`, { cause: recent.error });

  const rawPending = pending.data as unknown as RawPayment[];
  const rawRecent = recent.data as unknown as RawPayment[];
  const emails = await readEmails([...rawPending, ...rawRecent].flatMap((row) => (row.user_id ? [row.user_id] : [])));
  return {
    settings: {
      transferEnabled: settings.data.transfer_enabled,
      clabe: settings.data.clabe ?? "",
      bank: settings.data.bank ?? "",
      recipient: settings.data.recipient ?? "",
    },
    pending: rawPending.map((row) => toPaymentRow(row, emails)),
    recent: rawRecent.map((row) => toPaymentRow(row, emails)),
  };
}
