"use client";

import { useActionState } from "react";

import { CheckboxField, FormMessage, TextField } from "@/features/coach-admin/ui/fields";
import { IDLE } from "@/features/coach-admin/ui/form-state";
import { Button } from "@/shared/ui/primitives/button";

import type { AdminHabit } from "../application/manage-habits";
import { addHabitAction, updateHabitAction } from "./habit-admin-actions";

// Staff forms of /admin/habitos (odd/tasks/e14-wix-parity.md S4): one per habit, and one to add.

export function HabitForm({ habit }: { habit: AdminHabit }) {
  const [state, action, pending] = useActionState(updateHabitAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label={`Hábito ${habit.title}`}>
      <input type="hidden" name="id" value={habit.id} />
      <TextField name="title" label="Hábito" state={state} defaultValue={habit.title} />
      <CheckboxField name="isActive" label="Visible para las alumnas" state={state} defaultValue={habit.isActive ? "on" : null} />
      <FormMessage state={state} />
      <Button type="submit" variant="outline" disabled={pending} className="self-start">
        Guardar
      </Button>
    </form>
  );
}

export function AddHabitForm() {
  const [state, action, pending] = useActionState(addHabitAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Agregar hábito">
      <TextField name="title" label="Nuevo hábito" state={state} hint="Se agrega al final de la lista." />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Agregar hábito
      </Button>
    </form>
  );
}
