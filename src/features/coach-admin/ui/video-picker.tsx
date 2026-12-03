"use client";

import { useId, useState, useTransition } from "react";

import { formatDuration, type LibraryVideo, type LinkedVideo } from "@/features/program/domain/video";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { FormMessage } from "./fields";
import { type FormState, IDLE } from "./form-state";
import { searchVideosAction, type VideoSearchState } from "./video-actions";

// Bunny video picker (docs/technical-spec.md §7): shows the linked video, lists and searches the
// library through a Server Action (the API key stays on the server) and links or unlinks one.
// Videos Bunny is still processing are listed but cannot be chosen. Without `detach` the video
// cannot be removed (a library item always has one). A form that saves the video itself (a new
// library item) passes `onChoose` instead of `attach`: the choice stays in the browser.
export function VideoPicker({
  label,
  current,
  attach,
  detach,
  onChoose,
}: {
  label: string;
  current: LinkedVideo | null;
  attach?: (guid: string) => Promise<FormState>;
  detach?: () => Promise<FormState>;
  onChoose?: (video: LibraryVideo) => void;
}) {
  const searchId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<VideoSearchState | null>(null);
  const [videos, setVideos] = useState<LibraryVideo[]>([]);
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, startTransition] = useTransition();

  function search(page: number) {
    startTransition(async () => {
      const found = await searchVideosAction(query, String(page));
      setResults(found);
      if (found.status === "ok") setVideos((shown) => (page === 1 ? found.videos : [...shown, ...found.videos]));
    });
  }

  function choose(video: LibraryVideo) {
    if (onChoose) {
      onChoose(video);
      setOpen(false);
      return;
    }
    if (!attach) return;
    startTransition(async () => {
      const saved = await attach(video.guid);
      setState(saved);
      if (saved.status === "saved") setOpen(false);
    });
  }

  return (
    <section aria-label={label} className="flex flex-col gap-3 rounded-lg border border-dashed border-input px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {current ? (
            <>
              Video: <strong>{current.title}</strong>
              {current.durationSeconds !== null ? ` (${formatDuration(current.durationSeconds)})` : null}
            </>
          ) : (
            <span className="text-muted-foreground">Sin video</span>
          )}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pending}
            aria-expanded={open}
            onClick={() => {
              const opening = !open;
              setOpen(opening);
              if (opening && results === null) search(1);
            }}
          >
            {current ? "Cambiar video" : "Elegir video"}
          </Button>
          {current && detach ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(`¿Quitar "${current.title}"?`)) return;
                startTransition(async () => setState(await detach()));
              }}
            >
              Quitar video
            </Button>
          ) : null}
        </div>
      </div>
      <FormMessage state={state} />
      {open ? (
        <div className="flex flex-col gap-3">
          <form
            role="search"
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              search(1);
            }}
          >
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor={searchId}>Buscar en la librería</Label>
              <Input id={searchId} value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <Button type="submit" size="sm" disabled={pending}>
              Buscar
            </Button>
          </form>
          {results?.status === "error" ? (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {results.message}
            </p>
          ) : null}
          {results?.status === "ok" && videos.length === 0 ? <p className="text-sm text-muted-foreground">No hay videos con ese nombre.</p> : null}
          {videos.length > 0 ? (
            <ul aria-label="Videos de la librería" className="flex flex-col gap-2">
              {videos.map((video) => (
                <li key={video.guid} className="flex items-center justify-between gap-3 rounded-lg bg-card px-3 py-2">
                  <span className="text-sm">
                    {video.title}
                    <span className="text-muted-foreground">
                      {video.ready ? ` · ${formatDuration(video.durationSeconds)}` : " · Procesando"}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending || !video.ready}
                    aria-label={`Elegir ${video.title}`}
                    onClick={() => choose(video)}
                  >
                    Elegir
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {results?.status === "ok" && results.hasMore ? (
            <Button type="button" size="sm" variant="secondary" disabled={pending} className="self-start" onClick={() => search(results.page + 1)}>
              Ver más
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
