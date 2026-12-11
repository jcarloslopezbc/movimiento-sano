"use client";

import { useActionState, useState, useTransition } from "react";

import type { LibraryCategory } from "@/features/program/domain/library";
import { Button } from "@/shared/ui/primitives/button";

import { FormMessage, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { deleteLibraryCategoryAction, moveLibraryCategoryAction, saveLibraryCategoryAction } from "./library-category-actions";
import { DeleteButton } from "./program-forms";

// The checked ids travel back in `state.values[name]` joined by commas (uuids contain none), so a
// failed save keeps the boxes the coach had checked.
export function checkedIds(state: FormState, name: string, fallback: readonly string[] = []): string[] {
  const typed = state.values?.[name];
  if (typed === undefined) return [...fallback];
  return typed === "" ? [] : typed.split(",");
}

// One checkbox per library category; the server reads them with formData.getAll(name).
export function CategoryCheckboxes({
  name,
  legend,
  categories,
  selected,
  state,
  hint,
}: {
  name: string;
  legend: string;
  categories: LibraryCategory[];
  selected?: readonly string[];
  state: FormState;
  hint?: string;
}) {
  const checked = checkedIds(state, name, selected);
  const error = state.fieldErrors?.[name];
  return (
    <fieldset
      // Keyed by the boxes to show: React ignores a new defaultChecked on a mounted input, so after
      // a failed save the form reset would fall back to the first selection it rendered.
      key={checked.join(",")}
      aria-invalid={error ? true : undefined}
      className="flex flex-col gap-2"
    >
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      {categories.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay categorías: créalas en la biblioteca.</p> : null}
      {categories.map((category) => (
        <label key={category.id} className="flex items-center gap-3">
          <input type="checkbox" name={name} value={category.id} defaultChecked={checked.includes(category.id)} className="size-5 accent-primary" />
          {category.name}
        </label>
      ))}
      {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}

export function NewCategoryForm() {
  const [state, action, pending] = useActionState(saveLibraryCategoryAction.bind(null, null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Nueva categoría">
      <TextField name="name" label="Nombre de la nueva categoría" state={state} required />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Crear categoría
      </Button>
    </form>
  );
}

function CategoryRow({
  category,
  index,
  last,
  busy,
  onMove,
}: {
  category: LibraryCategory;
  index: number;
  last: boolean;
  busy: boolean;
  onMove: (toIndex: number) => void;
}) {
  const [state, action, pending] = useActionState(saveLibraryCategoryAction.bind(null, category.id), IDLE);
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <form action={action} className="flex flex-wrap items-end gap-2" aria-label={`Categoría ${category.name}`}>
        <div className="min-w-48 flex-1">
          <TextField name="name" label={`Nombre de ${category.name}`} state={state} defaultValue={category.name} required />
        </div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {`Renombrar ${category.name}`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={busy || index === 0}
          aria-label={`Subir categoría ${category.name}`}
          onClick={() => onMove(index - 1)}
        >
          ↑
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={busy || last}
          aria-label={`Bajar categoría ${category.name}`}
          onClick={() => onMove(index + 1)}
        >
          ↓
        </Button>
        <DeleteButton
          action={deleteLibraryCategoryAction.bind(null, category.id)}
          label={`Borrar categoría ${category.name}`}
          confirm={`¿Borrar la categoría "${category.name}"?`}
        />
      </form>
      <FormMessage state={state} />
    </li>
  );
}

// The categories in the coach's order; the arrows move one (each move sends the order on screen).
export function CategoryManager({ categories }: { categories: LibraryCategory[] }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const move = (categoryId: string, toIndex: number) =>
    startTransition(async () => setState(await moveLibraryCategoryAction(categoryId, toIndex, categories.map((category) => category.id))));
  return (
    <div className="flex flex-col gap-4">
      {categories.length === 0 ? (
        <p className="text-muted-foreground">Todavía no hay categorías.</p>
      ) : (
        <ol aria-label="Categorías de la biblioteca" aria-busy={pending} className="flex flex-col gap-2">
          {categories.map((category, index) => (
            <CategoryRow
              key={category.id}
              category={category}
              index={index}
              last={index === categories.length - 1}
              busy={pending}
              onMove={(toIndex) => move(category.id, toIndex)}
            />
          ))}
        </ol>
      )}
      <FormMessage state={state} />
      <NewCategoryForm />
    </div>
  );
}
