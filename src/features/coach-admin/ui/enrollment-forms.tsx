"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { grantEnrollmentAction, moveStudentAction, updateEnrollmentAction } from "./enrollment-actions";
import type { EnrollmentRow, WeekAdvance } from "./enrollment-data";
import { ENROLLMENT_STATUSES } from "./enrollment-validation";
import { FormMessage, SelectField, TextField } from "./fields";
import { IDLE } from "./form-state";
import { ENROLLMENT_SOURCE_LABELS, ENROLLMENT_STATUS_LABELS } from "./labels";

const STATUS_OPTIONS = ENROLLMENT_STATUSES.map((value) => ({ value, label: ENROLLMENT_STATUS_LABELS[value] }));
const SCOPE_OPTIONS = [
  { value: "whole", label: "Programa completo" },
  { value: "range", label: "Rango de bloques" },
];

export function enrollmentScope(enrollment: Pick<EnrollmentRow, "blockFrom" | "blockTo">): string {
  if (enrollment.blockFrom === null || enrollment.blockTo === null) return "Programa completo";
  return enrollment.blockFrom === enrollment.blockTo ? `Bloque ${enrollment.blockFrom}` : `Bloques ${enrollment.blockFrom} a ${enrollment.blockTo}`;
}

// Manual grant (spec §5.1 step 4): in-clinic patients and comps. The student is found by email.
export function ManualGrantForm({ programs }: { programs: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState(grantEnrollmentAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Nueva inscripción manual">
      <div className="grid grid-cols-2 gap-4">
        <TextField name="email" label="Correo de la alumna" state={state} hint="El correo con el que entra a la app." required />
        <SelectField name="programId" label="Programa" state={state} options={programs.map((program) => ({ value: program.id, label: program.title }))} />
        <SelectField name="scope" label="Alcance" state={state} defaultValue="whole" options={SCOPE_OPTIONS} emptyLabel="Elige…" />
        <div />
        <TextField name="blockFrom" label="Bloque inicial" state={state} inputMode="numeric" hint="Solo para un rango, de 1 en adelante." />
        <TextField name="blockTo" label="Bloque final" state={state} inputMode="numeric" />
        <TextField name="startsOn" label="Inicio (AAAA-MM-DD)" state={state} hint="Vacío = hoy." />
        <TextField name="endsOn" label="Fin (AAAA-MM-DD)" state={state} hint="Vacío = sin fin." />
      </div>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Crear inscripción
      </Button>
    </form>
  );
}

export function EnrollmentEditForm({ enrollment }: { enrollment: EnrollmentRow }) {
  const [state, action, pending] = useActionState(updateEnrollmentAction.bind(null, enrollment.id, enrollment.startsOn), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={`Inscripción de ${enrollment.student}`}>
      <div className="grid grid-cols-2 gap-4">
        <SelectField name="status" label="Estado" state={state} defaultValue={enrollment.status} options={STATUS_OPTIONS} />
        <TextField name="endsOn" label="Fin (AAAA-MM-DD)" state={state} defaultValue={enrollment.endsOn} hint="Vacío = sin fin." />
      </div>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar inscripción
      </Button>
    </form>
  );
}

const weekOptions = (weeksPerBlock: number) => Array.from({ length: weeksPerBlock }, (_, index) => ({ value: String(index + 1), label: `Semana ${index + 1}` }));
const AT = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" });

function positionLabel(position: { blockPosition: number; weekInBlock: number }): string {
  return `bloque ${position.blockPosition} · semana ${position.weekInBlock}`;
}

// "Mover a bloque X · semana Y" (odd/tasks/e21-week-by-completion.md S7): fixes a mistaken advance or
// skips weeks; any block this enrollment bought.
export function PositionForm({ enrollment }: { enrollment: EnrollmentRow }) {
  const [state, action, pending] = useActionState(moveStudentAction.bind(null, enrollment.id, enrollment.range), IDLE);
  const blocks = Array.from({ length: enrollment.range.last - enrollment.range.first + 1 }, (_, index) => enrollment.range.first + index);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={`Mover a ${enrollment.student}`}>
      <p className="text-sm font-semibold">Mover a bloque y semana</p>
      <div className="grid grid-cols-2 gap-4">
        <SelectField
          name="block"
          label="Bloque"
          state={state}
          defaultValue={String(enrollment.position?.blockPosition ?? enrollment.range.first)}
          options={blocks.map((block) => ({ value: String(block), label: `Bloque ${block}` }))}
        />
        <SelectField name="week" label="Semana" state={state} defaultValue={String(enrollment.position?.weekInBlock ?? 1)} options={weekOptions(enrollment.range.weeksPerBlock)} />
      </div>
      <FormMessage state={state} />
      <Button type="submit" variant="secondary" disabled={pending} className="self-start">
        Mover
      </Button>
    </form>
  );
}

// Her latest moves (S5): the days she skipped and her reason, so the coach knows.
function AdvanceList({ advances }: { advances: WeekAdvance[] }) {
  if (advances.length === 0) return null;
  return (
    <ul aria-label="Avances de semana" className="flex flex-col gap-1 text-sm text-muted-foreground">
      {advances.map((advance, index) => (
        <li key={`${advance.at}-${index}`}>
          {AT.format(new Date(advance.at))} · {advance.kind === "coach" ? "Movida por coach" : "Avanzó"}{" "}
          {advance.from ? `de ${positionLabel(advance.from)} ` : ""}a {positionLabel(advance.to)}
          {advance.missingDays.length > 0 ? ` · le faltaron los días ${advance.missingDays.join(", ")}` : ""}
          {advance.reason ? ` · “${advance.reason}”` : ""}
        </li>
      ))}
    </ul>
  );
}

export function EnrollmentList({ enrollments }: { enrollments: EnrollmentRow[] }) {
  if (enrollments.length === 0) return <p className="text-muted-foreground">Todavía no hay inscripciones.</p>;
  return (
    <ul aria-label="Inscripciones" className="flex flex-col gap-3">
      {enrollments.map((enrollment) => (
        <li key={enrollment.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3">
          <p className="text-sm">
            <strong>{enrollment.student}</strong> · {enrollment.program} · {enrollmentScope(enrollment)} · {ENROLLMENT_STATUS_LABELS[enrollment.status]} ·{" "}
            {enrollment.startsOn} a {enrollment.endsOn ?? "sin fin"} · {ENROLLMENT_SOURCE_LABELS[enrollment.source]}
            {enrollment.position ? ` · ${positionLabel(enrollment.position)}` : ""}
          </p>
          <AdvanceList advances={enrollment.advances} />
          <details>
            <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Editar inscripción de {enrollment.student}</summary>
            <div className="flex flex-col gap-6 pt-3">
              <EnrollmentEditForm enrollment={enrollment} />
              {enrollment.status === "active" ? <PositionForm enrollment={enrollment} /> : null}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
