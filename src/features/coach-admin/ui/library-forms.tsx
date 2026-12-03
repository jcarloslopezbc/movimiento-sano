"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";

import { LIBRARY_CATEGORIES, type LibraryCategory, type LibraryItem } from "@/features/program/domain/library";
import { formatDuration, type LinkedVideo } from "@/features/program/domain/video";
import { Button } from "@/shared/ui/primitives/button";

import { FormMessage, MarkdownField, SelectField, TextField } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { LEVEL_LABELS, LIBRARY_CATEGORY_LABELS, options } from "./labels";
import { createLibraryItemAction, deleteLibraryItemAction, moveLibraryItemAction, updateLibraryItemAction } from "./library-actions";
import { DeleteButton } from "./program-forms";
import { attachLibraryVideoAction } from "./video-actions";
import { VideoPicker } from "./video-picker";

const LIST_HINT = "Separa con comas (por ejemplo cadera, columna).";

function LibraryFields({ item, state }: { item?: LibraryItem; state: FormState }) {
  return (
    <>
      <SelectField name="category" label="Categoría" state={state} defaultValue={item?.category} options={options(LIBRARY_CATEGORY_LABELS)} />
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
export function NewLibraryItemForm() {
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
      <LibraryFields state={state} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Agregar a la biblioteca
      </Button>
    </form>
  );
}

export function LibraryItemForm({ item }: { item: LibraryItem }) {
  const [state, action, pending] = useActionState(updateLibraryItemAction.bind(null, item.id), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Datos del video">
      <LibraryFields item={item} state={state} />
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

// One category in its order. Reorder by dragging a row onto another, or with the arrow buttons
// (keyboard and touch), as the program blocks.
function CategoryList({ category, items }: { category: LibraryCategory; items: LibraryItem[] }) {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();
  const [dragged, setDragged] = useState<string | null>(null);
  const label = LIBRARY_CATEGORY_LABELS[category];

  const move = (itemId: string, toIndex: number) =>
    startTransition(async () =>
      setState(await moveLibraryItemAction(category, itemId, toIndex, items.map((item) => item.id))),
    );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl">{label}</h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Todavía no hay videos en esta categoría.</p>
      ) : (
        <ol aria-label={label} aria-busy={pending} className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={item.id}
              draggable={!pending}
              onDragStart={() => setDragged(item.id)}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged && dragged !== item.id) move(dragged, index);
              }}
              className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 data-[dragging=true]:opacity-50"
              data-dragging={dragged === item.id}
            >
              <span aria-hidden className="cursor-grab text-muted-foreground">
                ⠿
              </span>
              <Link href={`/admin/biblioteca/${item.id}`} className="flex-1 font-semibold underline-offset-4 hover:underline">
                {item.video.title}
              </Link>
              <span className="text-sm text-muted-foreground">
                {[item.level ? LEVEL_LABELS[item.level] : null, formatDuration(item.video.durationSeconds)].filter(Boolean).join(" · ")}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={pending || index === 0}
                aria-label={`Subir ${item.video.title}`}
                onClick={() => move(item.id, index - 1)}
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={pending || index === items.length - 1}
                aria-label={`Bajar ${item.video.title}`}
                onClick={() => move(item.id, index + 1)}
              >
                ↓
              </Button>
            </li>
          ))}
        </ol>
      )}
      <FormMessage state={state} />
    </section>
  );
}

export function LibraryList({ items }: { items: LibraryItem[] }) {
  return (
    <div className="flex flex-col gap-6">
      {LIBRARY_CATEGORIES.map((category) => (
        <CategoryList key={category} category={category} items={items.filter((item) => item.category === category)} />
      ))}
    </div>
  );
}
