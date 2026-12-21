import { connection } from "next/server";

import { pendingTransferStartNote } from "@/features/enrollment/domain/storefront";
import { accessToday } from "@/features/workout-session/domain/today";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// The transfer details of a guest purchase (odd/tasks/app-launch-sale.md T6, S6), read by the
// landing instructions page (`/lanzamiento/transferencia?ref=`) with a public reference: the bank
// details from the payment settings, the amount and status of the payment, and the program's
// start note while access is ahead. No buyer email or any other PII: the reference is the only
// secret, and it is what she writes in the transfer concept.
const REFERENCE = /^MS-[0-9A-F]{8}$/;

type GuestTransferPayment = {
  provider_session_id: string;
  amount_mxn: number | string;
  status: "pending" | "paid" | "failed" | "unfulfilled";
  program_id: string;
  program_offers: { title: string } | null;
};

export async function GET(request: Request) {
  await connection();
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  // Only the reference shape the app issues; anything else is not a transfer (and leaks nothing).
  if (!REFERENCE.test(reference)) return Response.json({ error: "not_found" }, { status: 404 });

  const service = createServiceSupabase();
  const { data: payment, error } = await service
    .from("payments")
    .select("provider_session_id, amount_mxn, status, program_id, program_offers(title)")
    .eq("provider_session_id", reference)
    .eq("provider", "transfer")
    .maybeSingle();
  if (error) {
    console.error(`Could not read the guest transfer ${reference}`, error);
    return Response.json({ error: "no_disponible" }, { status: 503 });
  }
  if (!payment) return Response.json({ error: "not_found" }, { status: 404 });
  const transfer = payment as unknown as GuestTransferPayment;

  // A visitor cannot read the settings (RLS keeps them for accounts), so the service client does.
  const { data: settings } = await service.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").maybeSingle();
  const details = settings as { transfer_enabled: boolean; clabe: string | null; bank: string | null; recipient: string | null } | null;
  if (!details?.transfer_enabled || !details.clabe || !details.bank || !details.recipient) {
    console.error(`Transfer details are not available for the guest transfer ${reference}`);
    return Response.json({ error: "no_disponible" }, { status: 503 });
  }

  const { data: program } = await service.from("programs").select("access_from").eq("id", transfer.program_id).maybeSingle();
  const accessFrom = (program as { access_from: string | null } | null)?.access_from ?? null;
  const today = accessToday();
  // The same pre-confirmation note the app shows her while the start is ahead.
  const startNote = transfer.status === "pending" && accessFrom && accessFrom > today ? pendingTransferStartNote(accessFrom) : null;

  return Response.json({
    reference: transfer.provider_session_id,
    amountMxn: Number(transfer.amount_mxn),
    planName: transfer.program_offers?.title ?? null,
    clabe: details.clabe,
    bank: details.bank,
    recipient: details.recipient,
    status: transfer.status,
    startNote,
  });
}
