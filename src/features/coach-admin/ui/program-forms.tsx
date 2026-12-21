"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";

import { type AccessMode, BLOCK_LENGTHS, type Block, DEFAULT_ACCESS_MODE, DEFAULT_MONTHS_PER_PERIOD, DEFAULT_WEEKS_PER_BLOCK, type Program, type ProgramOutline, type Week } from "@/features/program/domain/program";
import { Button } from "@/shared/ui/primitives/button";

import { CheckboxField, FormMessage, MarkdownField, SelectField, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { options, PROGRESSION_RULE_LABELS } from "./labels";
import {
  deleteBlockAction,
  deleteProgramAction,
  deleteWeekAction,
  moveBlockAction,
  saveBlockAction,
  saveProgramAction,
  saveWeekAction,
} from "./program-actions";

const ACCESS_MODE_OPTIONS: ReadonlyArray<{ value: AccessMode; label: string }> = [
  { value: "months", label: "Por meses (según la oferta)" },
  { value: "progress", label: "Por avance: registra hasta terminar lo que compró; después solo consulta" },
];

export function ProgramForm({ program }: { program?: Program }) {
  const [state, action, pending] = useActionState(saveProgramAction.bind(null, program?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={program ? "Datos del programa" : "Nuevo programa"}>
      <TextField name="title" label="Título" state={state} defaultValue={program?.title} required />
      <TextField
        name="slug"
        label="Identificador"
        state={state}
        defaultValue={program?.slug}
        hint="Minúsculas, números y guiones; aparece en las direcciones (por ejemplo guia-anual)."
        required
      />
      <TextField
        name="durationWeeks"
        label="Duración en semanas"
        state={state}
        defaultValue={program?.durationWeeks}
        inputMode="numeric"
        required
      />
      <TextField
        name="monthsPerPeriod"
        label="Bloques por periodo"
        state={state}
        defaultValue={program?.monthsPerPeriod ?? DEFAULT_MONTHS_PER_PERIOD}
        inputMode="numeric"
        hint="Cuántos bloques forman un periodo de venta: 1 = se vende bloque por bloque. Lo ya vendido no cambia."
      />
      <SelectField
        name="weeksPerBlock"
        label="Semanas por bloque"
        state={state}
        defaultValue={String(program?.weeksPerBlock ?? DEFAULT_WEEKS_PER_BLOCK)}
        options={BLOCK_LENGTHS.map((weeks) => ({ value: String(weeks), label: `${weeks} semanas` }))}
      />
      <SelectField
        name="accessMode"
        label="Duración del acceso"
        state={state}
        defaultValue={program?.accessMode ?? DEFAULT_ACCESS_MODE}
        options={ACCESS_MODE_OPTIONS}
      />
      <TextField
        name="accessFrom"
        label="Acceso a partir del (AAAA-MM-DD)"
        state={state}
        defaultValue={program?.accessFrom ?? ""}
        hint="Preventa, día de Ciudad de México. Quien compre antes empieza ese día; vacío = empieza el día de la compra. Lo ya vendido no cambia."
      />
      <MarkdownField
        name="description"
        label="Descripción para la tienda"
        state={state}
        defaultValue={program?.description}
        hint="La ven las alumnas que aún no compran este programa, junto al desglose bloqueado. Máximo 4000 caracteres."
      />
      <CheckboxField name="isPublished" label="Publicado (visible para las alumnas inscritas)" state={state} defaultValue={program?.isPublished ? "on" : ""} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {program ? "Guardar programa" : "Crear programa"}
      </Button>
    </form>
  );
}

export function BlockForm({ programId, block, nextPosition }: { programId: string; block?: Block; nextPosition?: number }) {
  const [state, action, pending] = useActionState(saveBlockAction.bind(null, programId, block?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={block ? "Datos del bloque" : "Nuevo bloque"}>
      <div className="grid grid-cols-[6rem_1fr] gap-4">
        <TextField name="position" label="Bloque" state={state} defaultValue={block?.position ?? nextPosition} inputMode="numeric" required />
        <TextField name="title" label="Título" state={state} defaultValue={block?.title} required />
      </div>
      <SelectField
        name="progressionRule"
        label="Regla de progresión"
        state={state}
        defaultValue={block?.progressionRule ?? "single_variable"}
        options={options(PROGRESSION_RULE_LABELS)}
      />
      {block ? (
        <>
          <TextField name="quote" label="Frase" state={state} defaultValue={block.quote} />
          <div className="grid grid-cols-3 gap-4">
            <TextField name="rpeMin" label="RPE mínimo" state={state} defaultValue={block.rpeMin} inputMode="decimal" />
            <TextField name="rpeMax" label="RPE máximo" state={state} defaultValue={block.rpeMax} inputMode="decimal" />
            <TextField name="rirTarget" label="RIR objetivo" state={state} defaultValue={block.rirTarget} inputMode="numeric" />
          </div>
          <TextField
            name="fatigueGate"
            label="Freno por fatiga"
            state={state}
            defaultValue={block.fatigueGate}
            inputMode="numeric"
            hint="Si la fatiga semanal supera este valor, no se sugiere progresar. Vacío = sin freno."
          />
          <MarkdownField name="goalMd" label="Objetivo" state={state} defaultValue={block.goalMd} />
          <MarkdownField name="guidelinesMd" label="Pautas" state={state} defaultValue={block.guidelinesMd} />
        </>
      ) : null}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {block ? "Guardar bloque" : "Crear bloque"}
      </Button>
    </form>
  );
}

export function WeekForm({ blockId, position, week }: { blockId: string; position: number; week?: Week }) {
  const [state, action, pending] = useActionState(saveWeekAction.bind(null, blockId, week?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label={`Semana ${position}`}>
      <input type="hidden" name="position" value={position} />
      <MarkdownField name="focusMd" label={`Enfoque de la semana ${position}`} state={state} defaultValue={week?.focusMd} />
      <CheckboxField
        name="isPublished"
        label={`Semana ${position} publicada`}
        state={state}
        defaultValue={week && !week.isPublished ? "" : "on"}
      />
      <FormMessage state={state} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {week ? "Guardar semana" : "Crear semana"}
        </Button>
        {week ? <DeleteButton action={deleteWeekAction.bind(null, week.id)} label={`Borrar semana ${position}`} confirm={`¿Borrar la semana ${position}?`} /> : null}
      </div>
    </form>
  );
}

// Deletes after a browser confirmation; shows why when storage refuses (e.g. enrollments).
export function DeleteButton({ action, label, confirm }: { action: () => Promise<FormState>; label: string; confirm: string }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(confirm)) return;
          startTransition(async () => setState(await action()));
        }}
      >
        {label}
      </Button>
      <FormMessage state={state} />
    </span>
  );
}

export function DeleteProgramButton({ programId, title }: { programId: string; title: string }) {
  return <DeleteButton action={deleteProgramAction.bind(null, programId)} label="Borrar programa" confirm={`¿Borrar "${title}" con todos sus bloques?`} />;
}

export function DeleteBlockButton({ programId, block }: { programId: string; block: Block }) {
  return (
    <DeleteButton
      action={deleteBlockAction.bind(null, programId, block.id)}
      label="Borrar bloque"
      confirm={`¿Borrar el bloque ${block.position} con sus semanas?`}
    />
  );
}

// Blocks in their order. Reorder by dragging a row onto another, or with the arrow buttons
// (keyboard and touch). Each move sends the block id and its target index.
export function BlockList({ programId, blocks, weeksPerBlock }: { programId: string; blocks: ProgramOutline["blocks"]; weeksPerBlock: number }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const [dragged, setDragged] = useState<string | null>(null);

  const move = (blockId: string, toIndex: number) =>
    startTransition(async () =>
      setState(await moveBlockAction(programId, blockId, toIndex, blocks.map((block) => block.id))),
    );

  if (blocks.length === 0) return <p className="text-muted-foreground">Este programa todavía no tiene bloques.</p>;

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Bloques" aria-busy={pending} className="flex flex-col gap-2">
        {blocks.map((block, index) => (
          <li
            key={block.id}
            draggable={!pending}
            onDragStart={() => setDragged(block.id)}
            onDragEnd={() => setDragged(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged && dragged !== block.id) move(dragged, index);
            }}
            className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 data-[dragging=true]:opacity-50"
            data-dragging={dragged === block.id}
          >
            <span aria-hidden className="cursor-grab text-muted-foreground">
              ⠿
            </span>
            <Link href={`/admin/programas/${programId}/bloques/${block.id}`} className="flex-1 font-semibold underline-offset-4 hover:underline">
              Bloque {block.position}: {block.title}
            </Link>
            <span className="text-sm text-muted-foreground">{block.weeks.length}/{weeksPerBlock} semanas</span>
            <Button type="button" variant="ghost" size="icon-sm" disabled={pending || index === 0} aria-label={`Subir el bloque ${block.position}`} onClick={() => move(block.id, index - 1)}>
              ↑
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={pending || index === blocks.length - 1}
              aria-label={`Bajar el bloque ${block.position}`}
              onClick={() => move(block.id, index + 1)}
            >
              ↓
            </Button>
          </li>
        ))}
      </ol>
      <FormMessage state={state} />
    </div>
  );
}
