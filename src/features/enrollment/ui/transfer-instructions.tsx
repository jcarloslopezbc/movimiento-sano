import { ClockIcon, InfoIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Badge } from "@/shared/ui/primitives/badge";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { readTransferInstructions } from "../application/read-purchase";
import { formatPrice, type PaymentStatus, startsOnNote } from "../domain/storefront";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import { groupClabe } from "./clabe";
import { CopyButton } from "./copy-button";

// Bank transfer details of one of her purchases, laid out after the SPEI panel of the Stitch
// design "Compra y Periodos": the pending badge and amount, the CLABE and the reference with copy
// buttons, bank and recipient, and when her access opens.

const STATUS_NOTE: Record<Exclude<PaymentStatus, "pending">, string> = {
  paid: "Recibimos tu transferencia y tu acceso ya está activo.",
  failed: "No pudimos confirmar esta transferencia. Si ya la hiciste, escríbenos con tu referencia.",
  unfulfilled: "Recibimos tu transferencia, pero no pudimos activar tu acceso. Escríbenos con tu referencia y lo resolvemos.",
};

// A detail she reads or copies; with a copy button the value takes the full width under it.
function Row({ label, value, copy }: { label: string; value: string; copy?: { label: string; value: string; copied: string } }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <dt className="pt-1 text-xs text-muted-foreground">{label}</dt>
        {copy ? <CopyButton value={copy.value} label={copy.label} copiedMessage={copy.copied} /> : null}
      </div>
      <dd className={`font-display font-bold tabular-nums ${copy ? "text-lg" : "text-base"}`}>{value}</dd>
    </div>
  );
}

// References look like MS-XXXXXXXX; anything else (including malformed escapes) is not hers.
const REFERENCE = /^MS-[0-9A-F]{8}$/;

export async function TransferInstructions({ reference }: { reference: string }) {
  // Per-request content: the transfer is hers (RLS plus the user filter), so any other reference is a 404.
  await connection();
  if (!REFERENCE.test(reference)) notFound();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await readTransferInstructions({ repository: createSupabaseEnrollmentRepository(supabase) }, { userId: data.user?.id ?? null, reference });
  if (result.status === "not_found") notFound();
  const { transfer, account } = result;
  // A pre-sale purchase does not open when it is paid: she is told the day it starts instead.
  const note = transfer.status === "pending" ? null : transfer.status === "paid" && transfer.startsOn ? `Recibimos tu transferencia. ${startsOnNote(transfer.startsOn)}` : STATUS_NOTE[transfer.status];
  const pending = note === null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {pending ? (
            <Badge variant="warning">
              <ClockIcon aria-hidden="true" />
              Pago pendiente por confirmar
            </Badge>
          ) : null}
          <p className="font-display text-lg font-bold tabular-nums">
            <span className="sr-only">Monto a transferir: </span>
            {formatPrice(transfer.amountMxn)}
          </p>
        </div>

        {pending && account ? (
          <>
            <dl className="flex flex-col gap-3 rounded-xl bg-muted p-3.5 ring-1 ring-border">
              <Row label="CLABE interbancaria" value={groupClabe(account.clabe)} copy={{ label: "Copiar CLABE", value: account.clabe, copied: "CLABE copiada" }} />
              <div className="grid grid-cols-2 gap-2 border-t pt-3">
                <Row label="Banco" value={account.bank} />
                <Row label="Destinatario" value={account.recipient} />
              </div>
              <div className="border-t pt-3">
                <Row
                  label="Referencia (escríbela en el concepto)"
                  value={transfer.reference}
                  copy={{ label: "Copiar referencia", value: transfer.reference, copied: "Referencia copiada" }}
                />
              </div>
            </dl>
            <p className="flex items-start gap-2.5 rounded-xl bg-secondary p-3.5 text-sm text-foreground">
              <InfoIcon aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-secondary-foreground" />
              {transfer.startsOn ? `Cuando confirmemos tu transferencia, ${startsOnNote(transfer.startsOn).replace(/^Tu/, "tu")}` : "Tu acceso se abre cuando confirmemos tu transferencia."}
            </p>
          </>
        ) : pending ? (
          <p className="text-muted-foreground">
            Los datos de transferencia no están disponibles por ahora. Tu referencia es <strong className="text-foreground">{transfer.reference}</strong>; escríbenos para recibirlos.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Referencia: {transfer.reference}</p>
            <p className="text-muted-foreground">{note}</p>
          </>
        )}

        <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Volver a las ofertas
        </Link>
      </CardContent>
    </Card>
  );
}
