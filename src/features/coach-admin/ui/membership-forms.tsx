"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  MEMBERSHIP_PAYMENT_TYPES,
  MEMBERSHIP_PERIODS,
  paymentTypeLabel,
  periodLabel,
} from "@/features/membership/domain/membership";
import { Button } from "@/shared/ui/primitives/button";

import { CheckboxField, FormMessage, TextField } from "./fields";
import { IDLE } from "./form-state";
import type { PlanDetail, PlanPrice, PlanSummary, ProgramChoice } from "./membership-data";
import { deletePlanAction, savePlanAction, savePlanPricesAction, savePlanProgramsAction } from "./membership-actions";
import { activeFieldName, priceFieldName } from "./membership-validation";
import { DeleteButton } from "./program-forms";

const MONEY = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

// Plan list line: "Mensual: Tarjeta (pago único) $990.00" for each price that is on.
export function priceSummary(prices: readonly PlanPrice[]): string {
  const active = prices.filter((price) => price.isActive);
  if (active.length === 0) return "Sin precios activos";
  return active
    .toSorted((a, b) => MEMBERSHIP_PERIODS.indexOf(a.period) - MEMBERSHIP_PERIODS.indexOf(b.period) || MEMBERSHIP_PAYMENT_TYPES.indexOf(a.paymentType) - MEMBERSHIP_PAYMENT_TYPES.indexOf(b.paymentType))
    .map((price) => `${periodLabel(price.period)} · ${paymentTypeLabel(price.paymentType)} ${MONEY.format(price.priceMxn)}`)
    .join("; ");
}

export function PlanList({ plans }: { plans: PlanSummary[] }) {
  if (plans.length === 0) return <p className="text-muted-foreground">Todavía no hay planes de membresía.</p>;
  return (
    <ul aria-label="Planes" className="flex flex-col gap-2">
      {plans.map((plan) => (
        <li key={plan.id} className="flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2">
          <Link href={`/admin/membresias/${plan.id}`} className="font-semibold underline-offset-4 hover:underline">
            {plan.title}
          </Link>
          <span className="text-sm text-muted-foreground">
            {plan.isActive ? "A la venta" : "Fuera de venta"} · {plan.programCount} {plan.programCount === 1 ? "programa" : "programas"}
          </span>
          <span className="text-sm text-muted-foreground">{priceSummary(plan.prices)}</span>
        </li>
      ))}
    </ul>
  );
}

// Title, description and on-sale switch; without a plan it creates one (a new plan starts off sale).
export function PlanForm({ plan }: { plan?: Pick<PlanDetail, "id" | "title" | "description" | "isActive"> }) {
  const [state, action, pending] = useActionState(savePlanAction.bind(null, plan?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={plan ? "Datos del plan" : "Nuevo plan"}>
      <TextField name="title" label="Nombre" state={state} defaultValue={plan?.title} required />
      <TextField name="description" label="Descripción" state={state} defaultValue={plan?.description} hint="Lo que ve la alumna al elegir el plan." />
      <CheckboxField name="isActive" label="A la venta" state={state} defaultValue={plan?.isActive ? "on" : ""} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {plan ? "Guardar plan" : "Crear plan"}
      </Button>
    </form>
  );
}

// All programs, published or not: a plan may include one before it opens.
export function PlanProgramsForm({ planId, programs, selected }: { planId: string; programs: ProgramChoice[]; selected: string[] }) {
  const [state, action, pending] = useActionState(savePlanProgramsAction.bind(null, planId), IDLE);
  const chosen = new Set(selected);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Programas del plan">
      {programs.length === 0 ? <p className="text-muted-foreground">Todavía no hay programas.</p> : null}
      {programs.map((program) => (
        <label key={program.id} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="programIds" value={program.id} defaultChecked={chosen.has(program.id)} className="size-5 accent-primary" />
          <span>
            {program.title}
            {program.isPublished ? "" : " (borrador)"}
          </span>
        </label>
      ))}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar programas
      </Button>
    </form>
  );
}

// Period × payment type. An empty price means "not sold that way"; the switch pauses a price.
export function PlanPricesForm({ planId, prices }: { planId: string; prices: PlanPrice[] }) {
  const [state, action, pending] = useActionState(savePlanPricesAction.bind(null, planId), IDLE);
  const find = (period: string, type: string) => prices.find((price) => price.period === period && price.paymentType === type);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Precios del plan">
      {MEMBERSHIP_PERIODS.map((period) => (
        <fieldset key={period} className="flex flex-col gap-3 rounded-lg border border-border px-3 py-3">
          <legend className="px-1 font-semibold">{periodLabel(period)}</legend>
          {MEMBERSHIP_PAYMENT_TYPES.map((type) => {
            const price = find(period, type);
            const name = priceFieldName(period, type);
            return (
              <div key={type} className="flex flex-col gap-2">
                <TextField
                  name={name}
                  label={`${periodLabel(period)} · ${paymentTypeLabel(type)} (MXN)`}
                  state={state}
                  defaultValue={price?.priceMxn}
                  inputMode="decimal"
                  hint="Vacío = no se vende así."
                />
                <CheckboxField
                  name={activeFieldName(period, type)}
                  label={`A la venta: ${periodLabel(period)} · ${paymentTypeLabel(type)}`}
                  state={state}
                  defaultValue={price === undefined || price.isActive ? "on" : ""}
                />
              </div>
            );
          })}
        </fieldset>
      ))}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar precios
      </Button>
    </form>
  );
}

export function DeletePlanButton({ planId, title }: { planId: string; title: string }) {
  return <DeleteButton action={deletePlanAction.bind(null, planId)} label="Borrar plan" confirm={`¿Borrar el plan "${title}"?`} />;
}
