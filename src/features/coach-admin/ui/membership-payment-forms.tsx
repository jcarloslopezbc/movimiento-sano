"use client";

import { useState, useTransition } from "react";

import { paymentTypeLabel, periodLabel } from "@/features/membership/domain/membership";
import { Button } from "@/shared/ui/primitives/button";

import { FormMessage } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { PAYMENT_PROVIDER_LABELS, PAYMENT_STATUS_LABELS } from "./labels";
import { confirmMembershipTransferAction, rejectMembershipTransferAction } from "./membership-actions";
import type { MembershipPaymentRow } from "./membership-data";

const MONEY = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });

const describe = (payment: MembershipPaymentRow) =>
  `${payment.plan} · ${periodLabel(payment.period)} · ${paymentTypeLabel(payment.paymentType)}`;

function MembershipTransferButtons({ payment }: { payment: MembershipPaymentRow }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const run = (action: (paymentId: string) => Promise<FormState>) => startTransition(async () => setState(await action(payment.id)));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => run(confirmMembershipTransferAction)}>
          Recibido
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(`¿Rechazar la transferencia ${payment.reference} de ${payment.student}?`)) return;
            run(rejectMembershipTransferAction);
          }}
        >
          Rechazar
        </Button>
      </div>
      <FormMessage state={state} />
    </div>
  );
}

export function PendingMembershipTransfers({ payments }: { payments: MembershipPaymentRow[] }) {
  if (payments.length === 0) return <p className="text-muted-foreground">No hay transferencias de membresía pendientes.</p>;
  return (
    <ul aria-label="Transferencias de membresía pendientes" className="flex flex-col gap-3">
      {payments.map((payment) => (
        <li key={payment.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3">
          <p className="text-sm">
            <strong>{payment.reference}</strong> · {payment.student} · {describe(payment)} · {MONEY.format(payment.amountMxn)} ·{" "}
            {DATE.format(new Date(payment.createdAt))}
          </p>
          <MembershipTransferButtons payment={payment} />
        </li>
      ))}
    </ul>
  );
}

export function RecentMembershipPayments({ payments }: { payments: MembershipPaymentRow[] }) {
  if (payments.length === 0) return <p className="text-muted-foreground">Todavía no hay pagos de membresía.</p>;
  return (
    <ul aria-label="Pagos de membresía recientes" className="flex flex-col gap-2">
      {payments.map((payment) => (
        <li key={payment.id} className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
          <strong>{PAYMENT_STATUS_LABELS[payment.status]}</strong> · {PAYMENT_PROVIDER_LABELS[payment.provider]} {payment.reference} · {payment.student} ·{" "}
          {describe(payment)} · {MONEY.format(payment.amountMxn)} · {DATE.format(new Date(payment.createdAt))}
        </li>
      ))}
    </ul>
  );
}
