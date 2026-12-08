import { ReceiptTextIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/shared/ui/primitives/badge";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { toPaymentRow, type PaymentRecord } from "../domain/payment-history";

export function PaymentsCard({ payments }: { payments: PaymentRecord[] }) {
  const rows = payments.map(toPaymentRow);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="flex items-center gap-2 text-xl">
          <ReceiptTextIcon aria-hidden="true" className="size-5" />
          Mis pagos e inscripciones
        </h2>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">Aún no tienes pagos.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-display font-bold">{row.title}</p>
                  <p className="text-sm text-muted-foreground">{row.detail}</p>
                  {row.reference ? <p className="text-sm text-muted-foreground">{row.reference}</p> : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <p className="font-display font-bold">{row.amount}</p>
                  <Badge variant={row.badge.tone}>{row.badge.label}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Comprar un programa
        </Link>
      </CardContent>
    </Card>
  );
}
