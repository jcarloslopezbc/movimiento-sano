"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";

import {
  ALERT_KINDS,
  type AlertFilter,
  alertFilterHref,
  type AlertKind,
  type AlertRecord,
  describeAlert,
  isUnresolved,
  STATUS_FILTERS,
  type StatusFilter,
} from "@/features/alerts/domain/alerts";
import { Badge } from "@/shared/ui/primitives/badge";
import { Button } from "@/shared/ui/primitives/button";
import { Label } from "@/shared/ui/primitives/label";

import { acknowledgeAlertAction, resolveAlertAction } from "./alert-actions";
import { FormMessage } from "./fields";
import { type FormState, IDLE } from "./form-state";

const DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });

export const KIND_FILTER_LABELS: Record<AlertKind | "all", string> = {
  all: "Todas",
  pain_reported: "Dolor reportado",
  high_fatigue_streak: "Fatiga alta",
  inactive: "Inactividad",
};

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  unresolved: "Sin resolver",
  open: "Nuevas",
  acknowledged: "Revisadas",
  resolved: "Resueltas",
};

const KIND_BADGE: Record<AlertKind, string> = {
  pain_reported: "bg-destructive/10 text-destructive",
  high_fatigue_streak: "bg-warning text-warning-foreground",
  inactive: "bg-muted text-muted-foreground",
};

function FilterLinks<T extends string>({
  label,
  options,
  labels,
  current,
  hrefFor,
}: {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  current: T;
  hrefFor: (option: T) => string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map((option) => {
        const selected = option === current;
        return (
          <Link
            key={option}
            href={hrefFor(option)}
            aria-current={selected ? "true" : undefined}
            scroll={false}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold ${selected ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-muted text-foreground hover:bg-secondary"}`}
          >
            {labels[option]}
          </Link>
        );
      })}
    </nav>
  );
}

function ResolveForm({ alert, onClose }: { alert: AlertRecord; onClose: () => void }) {
  const [state, action, pending] = useActionState(resolveAlertAction, IDLE);
  const error = state.fieldErrors?.note;
  const fieldId = `note-${alert.id}`;
  return (
    <form action={action} aria-label={`Resolver alerta de ${alert.student}`} className="flex w-full flex-col gap-2 border-t border-border pt-3">
      <input type="hidden" name="alertId" value={alert.id} />
      <Label htmlFor={fieldId}>Nota de resolución</Label>
      <textarea
        id={fieldId}
        name="note"
        required
        rows={3}
        defaultValue={state.values?.note ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className="rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
      />
      {error ? (
        <p id={`${fieldId}-error`} className="text-sm font-semibold text-destructive">
          {error}
        </p>
      ) : null}
      {state.status === "error" && !error ? <FormMessage state={state} /> : null}
      <div className="flex gap-2">
        <Button type="submit" size="touch" disabled={pending}>
          Guardar resolución
        </Button>
        <Button type="button" size="touch" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function AlertActions({ alert }: { alert: AlertRecord }) {
  const [resolving, setResolving] = useState(false);
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
      <div className="flex flex-wrap gap-2">
        {alert.status === "open" ? (
          <Button type="button" size="touch" variant="soft" disabled={pending} onClick={() => startTransition(async () => setState(await acknowledgeAlertAction(alert.id)))}>
            Marcar revisada
          </Button>
        ) : (
          <Badge variant="success" className="min-h-11 px-4 text-sm">
            Revisada
          </Badge>
        )}
        <Button type="button" size="touch" aria-expanded={resolving} onClick={() => setResolving((open) => !open)}>
          Resolver con nota
        </Button>
      </div>
      {state.status === "error" ? <FormMessage state={state} /> : null}
      {resolving ? (
        <div className="sm:basis-full">
          <ResolveForm alert={alert} onClose={() => setResolving(false)} />
        </div>
      ) : null}
    </div>
  );
}

function AlertRow({ alert }: { alert: AlertRecord }) {
  const text = describeAlert(alert);
  const unresolved = isUnresolved(alert.status);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5">
        <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full font-display font-bold ${KIND_BADGE[alert.kind]}`}>
          {alert.student.slice(0, 2).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-display font-bold break-all">{alert.student}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND_BADGE[alert.kind]}`}>{text.label}</span>
            {text.where ? <span className="text-sm text-muted-foreground">{text.where}</span> : null}
          </div>
          {text.detail ? <p className="text-muted-foreground">{alert.kind === "pain_reported" ? `“${text.detail}”` : text.detail}</p> : null}
          <p className="text-sm text-muted-foreground">Creada el {DATE.format(new Date(alert.createdAt))}</p>
          {alert.status === "resolved" ? (
            <p className="text-sm">
              <strong>Resuelta</strong>
              {alert.resolvedAt ? ` el ${DATE.format(new Date(alert.resolvedAt))}` : ""}
              {alert.note ? `: ${alert.note}` : " (sola, la alumna volvió a entrenar)."}
            </p>
          ) : null}
        </div>
      </div>
      {unresolved ? <AlertActions alert={alert} /> : null}
    </li>
  );
}

// The coach's alerts inbox (odd/tasks/e7-check-ins.md S5): filters by kind and status live in the URL.
export function AlertInbox({ alerts, filter, unresolvedTotal }: { alerts: AlertRecord[]; filter: AlertFilter; unresolvedTotal: number }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <FilterLinks
          label="Filtrar alertas por tipo"
          options={["all", ...ALERT_KINDS] as const}
          labels={KIND_FILTER_LABELS}
          current={filter.kind}
          hrefFor={(kind) => alertFilterHref({ ...filter, kind })}
        />
        <FilterLinks
          label="Filtrar alertas por estado"
          options={STATUS_FILTERS}
          labels={STATUS_FILTER_LABELS}
          current={filter.status}
          hrefFor={(status) => alertFilterHref({ ...filter, status })}
        />
      </div>
      {alerts.length === 0 ? (
        <p className="text-muted-foreground">{unresolvedTotal === 0 && filter.status === "unresolved" ? "No hay alertas sin resolver." : "No hay alertas con ese filtro."}</p>
      ) : (
        <ul aria-label="Alertas" className="flex flex-col gap-3">
          {alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} />
          ))}
        </ul>
      )}
    </div>
  );
}
