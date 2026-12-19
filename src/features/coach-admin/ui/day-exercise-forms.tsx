"use client";

import { useActionState, useState, useTransition } from "react";

import { type BlockRpe, blocksOutsideRpe, type DayExercise, formatPrescribedSets, formatSetsScheme, intensitiesOf } from "@/features/program/domain/day-exercise";
import { formatDuration } from "@/features/program/domain/video";
import { Button } from "@/shared/ui/primitives/button";

import { deleteDayExerciseAction, moveDayExerciseAction, saveDayExerciseAction } from "./day-exercise-actions";
import { CheckboxField, FormMessage, MarkdownField, SelectField, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { GOAL_TAG_LABELS, INTENSITY_TYPE_LABELS, options, PER_SIDE_LABELS } from "./labels";
import { DeleteButton } from "./program-forms";

export type CatalogOption = { value: string; label: string };
// The day's weeks and the blocks using its routine, to warn about RPE outside their ranges.
export type DayContext = { weekFrom: number; weekTo: number; blocks: BlockRpe[]; weeksPerBlock: number };

// One exercise of the day: the catalog exercise and an optional alternative, the sets in the guide's
// notation, rest and intensity (each a value or a range), tempo, goal, superset and the "send video
// for review" flag (spec §1.2 row schema; odd/tasks/e2-routine-standard.md S1-S3).
export function DayExerciseForm({
  templateId,
  dayId,
  catalog,
  row,
  number,
}: {
  templateId: string;
  dayId: string;
  catalog: CatalogOption[];
  row?: DayExercise;
  // The row's place in the list as shown (stored positions only order the rows and may skip numbers).
  number?: number;
}) {
  const [state, action, pending] = useActionState(saveDayExerciseAction.bind(null, templateId, dayId, row?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={row ? `Datos de ${number}. ${row.exerciseName}` : "Nuevo ejercicio del día"}>
      <SelectField name="exerciseId" label="Ejercicio" state={state} defaultValue={row?.exerciseId} options={catalog} />
      <SelectField
        name="alternativeExerciseId"
        label="Alternativa"
        state={state}
        defaultValue={row?.alternativeExerciseId}
        options={catalog}
        emptyLabel="Sin alternativa"
      />
      <TextField
        name="setsScheme"
        label="Series"
        state={state}
        defaultValue={row ? formatSetsScheme(row.setsScheme) : undefined}
        hint="Objetivo×series separadas con +: repeticiones (10×3), rango con guion (10-15×4), máximas (máx×3), segundos (30s×3) o minutos (20min); carga sugerida con @, sin usar + en ella (por ejemplo 15×1 @50% + 10×3)."
      />
      <SelectField
        name="perSide"
        label="Lado"
        state={state}
        defaultValue={row?.perSide}
        options={options(PER_SIDE_LABELS)}
        emptyLabel="En total"
        hint="Por ejemplo 10×3 por pierna: 10 repeticiones con cada pierna."
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField name="restSeconds" label="Descanso (segundos)" state={state} defaultValue={row?.restSeconds} inputMode="numeric" />
        <TextField
          name="restSecondsMax"
          label="Descanso máximo (segundos)"
          state={state}
          defaultValue={row?.restSecondsMax}
          inputMode="numeric"
          hint="Solo para un rango (por ejemplo 120 a 300)."
        />
        <SelectField
          name="intensityType"
          label="Intensidad"
          state={state}
          defaultValue={row?.intensityType}
          options={options(INTENSITY_TYPE_LABELS)}
          emptyLabel="Sin intensidad"
        />
        <TextField name="intensityValue" label="Valor de intensidad" state={state} defaultValue={row?.intensityValue} inputMode="decimal" />
        <TextField
          name="intensityValueMax"
          label="Valor máximo de intensidad"
          state={state}
          defaultValue={row?.intensityValueMax}
          inputMode="decimal"
          hint="Solo para un rango (por ejemplo RPE 9 a 10)."
        />
        <SelectField
          name="secondIntensityType"
          label="Segunda intensidad"
          state={state}
          defaultValue={row?.secondIntensityType}
          options={options(INTENSITY_TYPE_LABELS)}
          emptyLabel="Sin segunda intensidad"
          hint="Otra escala junto a la primera (por ejemplo RIR 2 / RPE 7 a 8)."
        />
        <TextField
          name="secondIntensityValue"
          label="Valor de la segunda intensidad"
          state={state}
          defaultValue={row?.secondIntensityValue}
          inputMode="decimal"
        />
        <TextField
          name="secondIntensityValueMax"
          label="Valor máximo de la segunda intensidad"
          state={state}
          defaultValue={row?.secondIntensityValueMax}
          inputMode="decimal"
          hint="Solo para un rango."
        />
        <TextField name="tempo" label="Tempo" state={state} defaultValue={row?.tempo} hint="Por ejemplo 3-1-2-0 o TUT2." />
        <SelectField name="goalTag" label="Objetivo" state={state} defaultValue={row?.goalTag} options={options(GOAL_TAG_LABELS)} emptyLabel="Sin objetivo" />
        <TextField name="supersetGroup" label="Superserie" state={state} defaultValue={row?.supersetGroup} hint="Misma letra = superserie (por ejemplo A)." />
      </div>
      <CheckboxField name="requiresReview" label="Pedir video para revisión de técnica" state={state} defaultValue={row?.requiresReview ? "on" : null} />
      <MarkdownField name="notesMd" label="Notas" state={state} defaultValue={row?.notesMd} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {row ? "Guardar ejercicio" : "Agregar ejercicio"}
      </Button>
    </form>
  );
}

const range = (from: string, to: string | null) => (to === null ? from : `${from} a ${to}`);

function summary(row: DayExercise): string {
  return [
    formatPrescribedSets(row),
    intensitiesOf(row)
      .map(({ type, value, max }) => `${INTENSITY_TYPE_LABELS[type]} ${range(String(value), max === null ? null : String(max))}`)
      .join(" / ") || null,
    row.restSeconds !== null
      ? `descanso ${range(formatDuration(row.restSeconds), row.restSecondsMax === null ? null : formatDuration(row.restSecondsMax))}`
      : null,
    row.supersetGroup ? `superserie ${row.supersetGroup}` : null,
    row.alternativeExerciseName ? `o ${row.alternativeExerciseName}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function rpeWarning(row: DayExercise, context: DayContext): string | null {
  const outside = blocksOutsideRpe(row, context, context.blocks, context.weeksPerBlock);
  if (outside.length === 0) return null;
  const ranges = outside.map((block) => `bloque ${block.position}: ${range(String(block.rpeMin ?? "–"), block.rpeMax === null ? null : String(block.rpeMax))}`);
  return `El RPE está fuera del rango del bloque (${ranges.join("; ")}).`;
}

// The day's exercises in order. Reorder by dragging a row onto another, or with the arrow buttons
// (keyboard and touch), as the program blocks; each row opens its own form.
export function DayExerciseList({
  templateId,
  dayId,
  catalog,
  rows,
  context,
}: {
  templateId: string;
  dayId: string;
  catalog: CatalogOption[];
  rows: DayExercise[];
  context: DayContext;
}) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const [dragged, setDragged] = useState<string | null>(null);

  const move = (rowId: string, toIndex: number) =>
    startTransition(async () =>
      setState(await moveDayExerciseAction(dayId, rowId, toIndex, rows.map((row) => row.id))),
    );

  if (rows.length === 0) return <p className="text-muted-foreground">Este día todavía no tiene ejercicios.</p>;

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Ejercicios del día" aria-busy={pending} className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li
            key={row.id}
            draggable={!pending}
            onDragStart={() => setDragged(row.id)}
            onDragEnd={() => setDragged(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged && dragged !== row.id) move(dragged, index);
            }}
            className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-2 data-[dragging=true]:opacity-50"
            data-dragging={dragged === row.id}
          >
            <div className="flex items-center gap-3">
              <span aria-hidden className="cursor-grab text-muted-foreground">
                ⠿
              </span>
              <div className="flex flex-1 flex-col">
                <span className="font-semibold">
                  {index + 1}. {row.exerciseName}
                  {row.goalTag ? <span className="font-normal text-muted-foreground"> ({GOAL_TAG_LABELS[row.goalTag]})</span> : null}
                </span>
                <span className="text-sm text-muted-foreground">{summary(row)}</span>
                {rpeWarning(row, context) ? (
                  <span role="note" className="text-sm text-amber-700 dark:text-amber-400">
                    {rpeWarning(row, context)}
                  </span>
                ) : null}
              </div>
              <Button type="button" variant="ghost" size="icon-sm" disabled={pending || index === 0} aria-label={`Subir ${row.exerciseName}`} onClick={() => move(row.id, index - 1)}>
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={pending || index === rows.length - 1}
                aria-label={`Bajar ${row.exerciseName}`}
                onClick={() => move(row.id, index + 1)}
              >
                ↓
              </Button>
            </div>
            <details>
              <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Editar {row.exerciseName}</summary>
              <div className="flex flex-col gap-4 pt-3">
                <DayExerciseForm templateId={templateId} dayId={dayId} catalog={catalog} row={row} number={index + 1} />
                <DeleteButton
                  action={deleteDayExerciseAction.bind(null, dayId, row.id)}
                  label="Quitar del día"
                  confirm={`¿Quitar "${row.exerciseName}" de este día?`}
                />
              </div>
            </details>
          </li>
        ))}
      </ol>
      <FormMessage state={state} />
    </div>
  );
}
