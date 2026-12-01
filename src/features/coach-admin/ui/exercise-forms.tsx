"use client";

import { useActionState } from "react";

import type { Exercise } from "@/features/program/domain/exercise";
import { Button } from "@/shared/ui/primitives/button";

import { deleteExerciseAction, saveExerciseAction } from "./exercise-actions";
import { FormMessage, MarkdownField, TextField } from "./fields";
import { IDLE } from "./form-state";
import { DeleteButton } from "./program-forms";
import { attachExerciseVideoAction, detachExerciseVideoAction } from "./video-actions";
import { VideoPicker } from "./video-picker";

const LIST_HINT = "Separa con comas (por ejemplo glúteos, isquios).";

export function ExerciseForm({ exercise }: { exercise?: Exercise }) {
  const [state, action, pending] = useActionState(saveExerciseAction.bind(null, exercise?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={exercise ? "Datos del ejercicio" : "Nuevo ejercicio"}>
      <TextField name="name" label="Nombre" state={state} defaultValue={exercise?.name} required />
      <TextField
        name="muscleGroups"
        label="Grupos musculares"
        state={state}
        defaultValue={exercise?.muscleGroups.join(", ")}
        hint={LIST_HINT}
      />
      <TextField name="equipment" label="Equipo" state={state} defaultValue={exercise?.equipment.join(", ")} hint={LIST_HINT} />
      <MarkdownField name="cuesMd" label="Indicaciones" state={state} defaultValue={exercise?.cuesMd} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {exercise ? "Guardar ejercicio" : "Crear ejercicio"}
      </Button>
    </form>
  );
}

export function DeleteExerciseButton({ exercise }: { exercise: Exercise }) {
  return (
    <DeleteButton
      action={deleteExerciseAction.bind(null, exercise.id)}
      label="Borrar ejercicio"
      confirm={`¿Borrar "${exercise.name}" del catálogo?`}
    />
  );
}

export function ExerciseVideo({ exercise }: { exercise: Exercise }) {
  return (
    <VideoPicker
      label="Video demostrativo"
      current={exercise.demoVideo}
      attach={attachExerciseVideoAction.bind(null, exercise.id)}
      detach={detachExerciseVideoAction.bind(null, exercise.id)}
    />
  );
}
