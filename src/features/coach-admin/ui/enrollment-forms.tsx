"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { grantEnrollmentAction, updateEnrollmentAction } from "./enrollment-actions";
import type { EnrollmentRow } from "./enrollment-data";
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
        <TextField name="unlockOffset" label="Ajuste de desbloqueo" state={state} inputMode="numeric" hint="Bloques adelantados (+) o atrasados (-), de -11 a 11. Vacío = 0." />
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
      <div className="grid grid-cols-3 gap-4">
        <SelectField name="status" label="Estado" state={state} defaultValue={enrollment.status} options={STATUS_OPTIONS} />
        <TextField name="endsOn" label="Fin (AAAA-MM-DD)" state={state} defaultValue={enrollment.endsOn} hint="Vacío = sin fin." />
        <TextField name="unlockOffset" label="Ajuste de desbloqueo" state={state} defaultValue={enrollment.unlockOffset} inputMode="numeric" hint="De -11 a 11." />
      </div>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar inscripción
      </Button>
    </form>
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
            {enrollment.startsOn} a {enrollment.endsOn ?? "sin fin"} · {ENROLLMENT_SOURCE_LABELS[enrollment.source]} · ajuste {enrollment.unlockOffset}
          </p>
          <details>
            <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Editar inscripción de {enrollment.student}</summary>
            <div className="pt-3">
              <EnrollmentEditForm enrollment={enrollment} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
