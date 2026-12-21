"use client";

import { useActionState } from "react";

import type { Block } from "@/features/program/domain/program";
import { type BlockMapping, type WorkoutDay, type WorkoutTemplate, weeksOfBlock } from "@/features/program/domain/routine";
import { Button } from "@/shared/ui/primitives/button";

import { CheckboxField, FormMessage, MarkdownField, SelectField, TextField } from "./fields";
import { IDLE } from "./form-state";
import { ALL_LEVELS_LABEL, ENVIRONMENT_LABELS, LEVEL_LABELS, options } from "./labels";
import { DeleteButton } from "./program-forms";
import {
  deleteBlockMappingAction,
  deleteDayAction,
  deleteTemplateAction,
  saveBlockMappingAction,
  saveDayAction,
  saveTemplateAction,
} from "./routine-actions";
import { attachDayVideoAction, detachDayVideoAction } from "./video-actions";
import { VideoPicker } from "./video-picker";

export function TemplateForm({ programId, template }: { programId: string; template?: WorkoutTemplate }) {
  const [state, action, pending] = useActionState(saveTemplateAction.bind(null, programId, template?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={template ? "Datos de la rutina" : "Nueva rutina"}>
      <TextField name="title" label="Título" state={state} defaultValue={template?.title} required />
      <div className="grid grid-cols-2 gap-4">
        <SelectField name="environment" label="Entorno" state={state} defaultValue={template?.environment} options={options(ENVIRONMENT_LABELS)} />
        <SelectField name="level" label="Nivel" state={state} defaultValue={template?.level} options={options(LEVEL_LABELS)} emptyLabel={ALL_LEVELS_LABEL} />
      </div>
      <TextField
        name="coverWeeks"
        label="Duración en semanas"
        state={state}
        defaultValue={template?.coverWeeks}
        inputMode="numeric"
        hint="Una rutina de 8 semanas cubre 2 bloques."
        required
      />
      <MarkdownField
        name="progressionMd"
        label="Progresión"
        state={state}
        defaultValue={template?.progressionMd}
        hint="Cómo avanza la rutina por semanas (por ejemplo: Semanas 1-2: técnica, RPE 7-8)."
      />
      <CheckboxField
        name="isPublished"
        label="Publicada (las alumnas ven esta versión)"
        state={state}
        defaultValue={template && !template.isPublished ? "" : "on"}
      />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {template ? "Guardar rutina" : "Crear rutina"}
      </Button>
    </form>
  );
}

export function DeleteTemplateButton({ programId, template }: { programId: string; template: WorkoutTemplate }) {
  return (
    <DeleteButton
      action={deleteTemplateAction.bind(null, programId, template.id)}
      label="Borrar rutina"
      confirm={`¿Borrar la rutina "${template.title}" con sus días?`}
    />
  );
}

// One training day: repeats on its weekday from one routine week to another.
export function DayForm({ templateId, day, label }: { templateId: string; day?: WorkoutDay; label: string }) {
  const [state, action, pending] = useActionState(saveDayAction.bind(null, templateId, day?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label={label}>
      <TextField name="title" label="Título del día" state={state} defaultValue={day?.title} required />
      <div className="grid grid-cols-3 gap-3">
        <TextField name="dayIndex" label="Día (1-5)" state={state} defaultValue={day?.dayIndex} inputMode="numeric" required />
        <TextField name="weekFrom" label="Desde la semana" state={state} defaultValue={day?.weekFrom ?? 1} inputMode="numeric" required />
        <TextField name="weekTo" label="Hasta la semana" state={state} defaultValue={day?.weekTo} inputMode="numeric" required />
      </div>
      <FormMessage state={state} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {day ? "Guardar día" : "Crear día"}
        </Button>
        {day ? (
          <DeleteButton action={deleteDayAction.bind(null, day.id)} label="Borrar día" confirm={`¿Borrar "${day.title}"?`} />
        ) : null}
      </div>
    </form>
  );
}

export function DayVideo({ templateId, day, label }: { templateId: string; day: WorkoutDay; label: string }) {
  return (
    <VideoPicker
      label={`Video del ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
      current={day.video}
      attach={attachDayVideoAction.bind(null, templateId, day.id)}
      detach={detachDayVideoAction.bind(null, templateId, day.id)}
    />
  );
}

// Which blocks use this routine, and from which routine week. Only blocks of the same program.
export function BlockMappings({
  template,
  blocks,
  weeksPerBlock,
}: {
  template: WorkoutTemplate;
  blocks: Array<Pick<Block, "id" | "position" | "title">>;
  weeksPerBlock: number;
}) {
  const [state, action, pending] = useActionState(saveBlockMappingAction.bind(null, template.id), IDLE);
  const blockName = (mapping: BlockMapping) => {
    const block = blocks.find((candidate) => candidate.id === mapping.blockId);
    return block ? `Bloque ${block.position}: ${block.title}` : "Bloque";
  };
  return (
    <div className="flex flex-col gap-4">
      {template.blocks.length === 0 ? (
        <p className="text-muted-foreground">Ningún bloque usa esta rutina todavía.</p>
      ) : (
        <ul aria-label="Bloques que usan la rutina" className="flex flex-col gap-2">
          {template.blocks.map((mapping) => {
            const weeks = weeksOfBlock(mapping.weekOffset, weeksPerBlock);
            return (
              <li key={mapping.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <span>
                  {blockName(mapping)} → semanas {weeks.from} a {weeks.to}
                </span>
                <DeleteButton
                  action={deleteBlockMappingAction.bind(null, mapping.id)}
                  label="Quitar"
                  confirm={`¿Quitar ${blockName(mapping)} de esta rutina?`}
                />
              </li>
            );
          })}
        </ul>
      )}
      <form action={action} className="flex flex-col gap-3" aria-label="Asignar bloque">
        <div className="grid grid-cols-[1fr_9rem] gap-3">
          <SelectField
            name="blockId"
            label="Bloque"
            state={state}
            options={blocks.map((block) => ({ value: block.id, label: `Bloque ${block.position}: ${block.title}` }))}
          />
          <TextField name="firstWeek" label="Desde la semana" state={state} defaultValue={1} inputMode="numeric" required />
        </div>
        <FormMessage state={state} />
        <Button type="submit" size="sm" disabled={pending} className="self-start">
          Asignar bloque
        </Button>
      </form>
    </div>
  );
}
