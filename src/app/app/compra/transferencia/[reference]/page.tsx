import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { readTransferInstructions } from "@/features/enrollment/application/read-purchase";
import { formatPrice, type PaymentStatus } from "@/features/enrollment/domain/storefront";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Datos para tu transferencia",
};

const STATUS_NOTE: Record<Exclude<PaymentStatus, "pending">, string> = {
  paid: "Recibimos tu transferencia y tu acceso ya está activo.",
  failed: "No pudimos confirmar esta transferencia. Si ya la hiciste, escríbenos con tu referencia.",
  unfulfilled: "Recibimos tu transferencia, pero no pudimos activar tu acceso. Escríbenos con tu referencia y lo resolvemos.",
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold break-all">{value}</dd>
    </div>
  );
}

async function Instructions({ params }: { params: PageProps<"/app/compra/transferencia/[reference]">["params"] }) {
  // Per-request content: the transfer is hers (RLS plus the user filter), so any other reference is a 404.
  await connection();
  const { reference } = await params;
  // References look like MS-XXXXXXXX; anything else (including malformed escapes) is not hers.
  if (!/^MS-[0-9A-F]{8}$/.test(reference)) notFound();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await readTransferInstructions(
    { repository: createSupabaseEnrollmentRepository(supabase) },
    { userId: data.user?.id ?? null, reference },
  );
  if (result.status === "not_found") notFound();
  const { transfer, account } = result;

  return (
    <>
      <p className="text-muted-foreground">Monto a transferir: <strong className="text-foreground">{formatPrice(transfer.amountMxn)}</strong></p>
      {transfer.status === "pending" ? (
        account ? (
          <>
            <dl className="flex flex-col gap-3 text-left">
              <Detail label="CLABE" value={account.clabe} />
              <Detail label="Banco" value={account.bank} />
              <Detail label="Destinatario" value={account.recipient} />
              <Detail label="Referencia (escríbela en el concepto)" value={transfer.reference} />
            </dl>
            <p className="text-muted-foreground">Tu acceso se abre cuando confirmemos tu transferencia.</p>
          </>
        ) : (
          <p className="text-muted-foreground">
            Los datos de transferencia no están disponibles por ahora. Tu referencia es <strong className="text-foreground">{transfer.reference}</strong>; escríbenos para recibirlos.
          </p>
        )
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Referencia: {transfer.reference}</p>
          <p className="text-muted-foreground">{STATUS_NOTE[transfer.status]}</p>
        </>
      )}
    </>
  );
}

export default function TransferInstructionsPage(props: PageProps<"/app/compra/transferencia/[reference]">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4 text-center">
          <p className="eyebrow">Compra</p>
          <h1 className="text-3xl">Paga por transferencia</h1>
          <Suspense>
            <Instructions params={props.params} />
          </Suspense>
          <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Volver a las ofertas
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
