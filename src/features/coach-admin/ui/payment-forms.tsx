"use client";

import { useActionState, useState, useTransition } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { CheckboxField, FormMessage, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { confirmTransferAction, rejectTransferAction, saveTransferSettingsAction } from "./payment-actions";
import type { PaymentRow, TransferSettingsRow } from "./payment-data";
import { PAYMENT_PROVIDER_LABELS, PAYMENT_STATUS_LABELS } from "./labels";

const MONEY = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });

// The transfer details students see (S8). Transfers can only be on with all three fields.
export function TransferSettingsForm({ settings }: { settings: TransferSettingsRow }) {
  const [state, action, pending] = useActionState(saveTransferSettingsAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Datos de transferencia">
      <TextField name="clabe" label="CLABE" state={state} defaultValue={settings.clabe} inputMode="numeric" hint="18 dígitos." />
      <TextField name="bank" label="Banco" state={state} defaultValue={settings.bank} />
      <TextField name="recipient" label="Destinatario" state={state} defaultValue={settings.recipient} />
      <CheckboxField name="transferEnabled" label="Aceptar pagos por transferencia" state={state} defaultValue={settings.transferEnabled ? "on" : ""} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar datos
      </Button>
    </form>
  );
}

// Marks a pending transfer as received (grants access) or rejected (asks first).
export function TransferReviewButtons({ payment }: { payment: PaymentRow }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const run = (action: (paymentId: string) => Promise<FormState>) => startTransition(async () => setState(await action(payment.id)));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => run(confirmTransferAction)}>
          Recibido
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(`¿Rechazar la transferencia ${payment.reference} de ${payment.student}?`)) return;
            run(rejectTransferAction);
          }}
        >
          Rechazar
        </Button>
      </div>
      <FormMessage state={state} />
    </div>
  );
}

export function PendingTransfers({ payments }: { payments: PaymentRow[] }) {
  if (payments.length === 0) return <p className="text-muted-foreground">No hay transferencias pendientes.</p>;
  return (
    <ul aria-label="Transferencias pendientes" className="flex flex-col gap-3">
      {payments.map((payment) => (
        <li key={payment.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3">
          <p className="text-sm">
            <strong>{payment.reference}</strong> · {payment.student} · {payment.program}: {payment.offer} · {MONEY.format(payment.amountMxn)} ·{" "}
            {DATE.format(new Date(payment.createdAt))}
          </p>
          <TransferReviewButtons payment={payment} />
        </li>
      ))}
    </ul>
  );
}

export function RecentPayments({ payments }: { payments: PaymentRow[] }) {
  if (payments.length === 0) return <p className="text-muted-foreground">Todavía no hay pagos.</p>;
  return (
    <ul aria-label="Pagos recientes" className="flex flex-col gap-2">
      {payments.map((payment) => (
        <li
          key={payment.id}
          className={`rounded-lg border px-3 py-2 text-sm ${payment.status === "unfulfilled" ? "border-destructive bg-destructive/10" : "border-border bg-card"}`}
        >
          <strong>{PAYMENT_STATUS_LABELS[payment.status]}</strong> · {PAYMENT_PROVIDER_LABELS[payment.provider]} {payment.reference} · {payment.student} ·{" "}
          {payment.program}: {payment.offer} · {MONEY.format(payment.amountMxn)} · {DATE.format(new Date(payment.createdAt))}
          {payment.status === "unfulfilled" ? " · Pagó y ya no había bloques: reembolsa el pago." : ""}
        </li>
      ))}
    </ul>
  );
}
