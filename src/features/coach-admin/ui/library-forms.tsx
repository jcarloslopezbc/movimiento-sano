"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";

import type { Exercise } from "@/features/program/domain/exercise";
import type { LibraryCategory, LibraryItem } from "@/features/program/domain/library";
import { formatDuration, type LinkedVideo } from "@/features/program/domain/video";
import { Button } from "@/shared/ui/primitives/button";

import { FormMessage, MarkdownField, SelectField, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { LEVEL_LABELS, options } from "./labels";
import {
  createLibraryItemAction,
  deleteLibraryItemAction,
  moveLibraryExerciseAction,
  moveLibraryItemAction,
  updateLibraryItemAction,
} from "./library-actions";
import { CategoryCheckboxes } from "./library-category-forms";
import { DeleteButton } from "./program-forms";
import { attachLibraryVideoAction } from "./video-actions";
import { VideoPicker } from "./video-picker";

const LIST_HINT = "Separa con comas (por ejemplo cadera, columna).";

function LibraryFields({ item, state, categories }: { item?: LibraryItem; state: FormState; categories: LibraryCategory[] }) {
  return (
    <>
      <CategoryCheckboxes
        name="categoryIds"
        legend="Categorías"
        categories={categories}
        selected={item?.categories.map((link) => link.categoryId)}
        state={state}
        hint="Elige al menos una; el video se muestra en todas las que marques."
      />
      <SelectField name="level" label="Nivel" state={state} defaultValue={item?.level} options={options(LEVEL_LABELS)} emptyLabel="Sin nivel" />
      <TextField name="bodyZones" label="Zonas del cuerpo" state={state} defaultValue={item?.bodyZones.join(", ")} hint={LIST_HINT} />
      <TextField
        name="conditions"
        label="Condiciones"
        state={state}
        defaultValue={item?.conditions.join(", ")}
        hint="Separa con comas (por ejemplo lumbalgia, fascitis plantar)."
      />
      <MarkdownField name="whenToUseMd" label="Cuándo usarlo" state={state} defaultValue={item?.whenToUseMd} />
    </>
  );
}

// A new item: the video is chosen first in the picker (kept in the browser) and sent with the
// form; the server reads it again from Bunny before creating the item.
export function NewLibraryItemForm({ categories }: { categories: LibraryCategory[] }) {
  const [state, action, pending] = useActionState(createLibraryItemAction, IDLE);
  const [video, setVideo] = useState<(LinkedVideo & { guid: string }) | null>(null);
  const videoError = state.fieldErrors?.video;
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Nuevo video de la biblioteca">
      <div className="flex flex-col gap-2">
        <VideoPicker
          label="Video"
          current={video}
          onChoose={(chosen) => setVideo({ id: chosen.guid, guid: chosen.guid, title: chosen.title, durationSeconds: chosen.durationSeconds })}
        />
        <input type="hidden" name="videoGuid" value={video?.guid ?? ""} />
        {videoError ? <p className="text-sm font-semibold text-destructive">{videoError}</p> : null}
      </div>
      <LibraryFields state={state} categories={categories} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Agregar a la biblioteca
      </Button>
    </form>
  );
}

export function LibraryItemForm({ item, categories }: { item: LibraryItem; categories: LibraryCategory[] }) {
  const [state, action, pending] = useActionState(updateLibraryItemAction.bind(null, item.id), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Datos del video">
      <LibraryFields item={item} state={state} categories={categories} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar
      </Button>
    </form>
  );
}

// The video can be changed but not removed: every library item needs one.
export function LibraryItemVideo({ item }: { item: LibraryItem }) {
  return <VideoPicker label="Video" current={item.video} attach={attachLibraryVideoAction.bind(null, item.id)} />;
}

export function DeleteLibraryItemButton({ item }: { item: LibraryItem }) {
  return (
    <DeleteButton
      action={deleteLibraryItemAction.bind(null, item.id)}
      label="Quitar de la biblioteca"
      confirm={`¿Quitar "${item.video.title}" de la biblioteca? El video sigue en Bunny.`}
    />
  );
}

type Row = { id: string; name: string; href: string; detail?: string; note?: string };

// One list in its order. Reorder by dragging a row onto another, or with the arrow buttons
// (keyboard and touch), as the program blocks. `noun` goes in the arrow labels ("Subir video X").
function ReorderableList({
  label,
  noun,
  rows,
  onMove,
}: {
  label: string;
  noun: string;
  rows: Row[];
  onMove: (id: string, toIndex: number, seenOrder: string[]) => Promise<FormState>;
}) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const [dragged, setDragged] = useState<string | null>(null);

  const move = (id: string, toIndex: number) =>
    startTransition(async () => setState(await onMove(id, toIndex, rows.map((row) => row.id))));

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label={label} aria-busy={pending} className="flex flex-col gap-2">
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
            className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 data-[dragging=true]:opacity-50"
            data-dragging={dragged === row.id}
          >
            <span aria-hidden className="cursor-grab text-muted-foreground">
              ⠿
            </span>
            <Link href={row.href} className="flex-1 font-semibold underline-offset-4 hover:underline">
              {row.name}
            </Link>
            {row.note ? <span className="text-sm text-muted-foreground">{row.note}</span> : null}
            {row.detail ? <span className="text-sm text-muted-foreground">{row.detail}</span> : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={pending || index === 0}
              aria-label={`Subir ${noun}${row.name}`}
              onClick={() => move(row.id, index - 1)}
            >
              ↑
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={pending || index === rows.length - 1}
              aria-label={`Bajar ${noun}${row.name}`}
              onClick={() => move(row.id, index + 1)}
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

// One category: its videos first (by their place in it), then its catalog exercises.
function CategorySection({
  category,
  items,
  exercises,
}: {
  category: LibraryCategory;
  items: LibraryItem[];
  exercises: Array<{ exercise: Exercise; position: number }>;
}) {
  const videos = items
    .flatMap((item) => {
      const link = item.categories.find((candidate) => candidate.categoryId === category.id);
      return link ? [{ item, position: link.position }] : [];
    })
    .sort((a, b) => a.position - b.position)
    .map(({ item }) => item);
  const placed = [...exercises].sort((a, b) => a.position - b.position).map(({ exercise }) => exercise);

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl">{category.name}</h2>
      {videos.length === 0 && placed.length === 0 ? <p className="text-muted-foreground">Todavía no hay videos ni ejercicios en esta categoría.</p> : null}
      {videos.length > 0 ? (
        <ReorderableList
          label={category.name}
          noun=""
          rows={videos.map((item) => ({
            id: item.id,
            name: item.video.title,
            href: `/admin/biblioteca/${item.id}`,
            detail: [item.level ? LEVEL_LABELS[item.level] : null, formatDuration(item.video.durationSeconds)].filter(Boolean).join(" · "),
          }))}
          onMove={(id, toIndex, seen) => moveLibraryItemAction(category.id, id, toIndex, seen)}
        />
      ) : null}
      {placed.length > 0 ? (
        <ReorderableList
          label={`Ejercicios en ${category.name}`}
          noun="ejercicio "
          rows={placed.map((exercise) => ({
            id: exercise.id,
            name: exercise.name,
            href: `/admin/ejercicios/${exercise.id}`,
            note: exercise.demoVideoId ? undefined : "Sin video demo: no se muestra",
          }))}
          onMove={(id, toIndex, seen) => moveLibraryExerciseAction(category.id, id, toIndex, seen)}
        />
      ) : null}
    </section>
  );
}

export function LibraryList({
  categories,
  items,
  exercises,
  exerciseLinks,
}: {
  categories: LibraryCategory[];
  items: LibraryItem[];
  exercises: Exercise[];
  exerciseLinks: Array<{ exerciseId: string; categoryId: string; position: number }>;
}) {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return (
    <div className="flex flex-col gap-6">
      {categories.map((category) => (
        <CategorySection
          key={category.id}
          category={category}
          items={items}
          exercises={exerciseLinks.flatMap((link) => {
            const exercise = byId.get(link.exerciseId);
            return link.categoryId === category.id && exercise ? [{ exercise, position: link.position }] : [];
          })}
        />
      ))}
    </div>
  );
}
