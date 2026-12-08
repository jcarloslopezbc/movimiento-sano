"use client";

import { CirclePlayIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Player } from "@/features/workout-session/ui/player";
import { Badge } from "@/shared/ui/primitives/badge";
import { Button } from "@/shared/ui/primitives/button";
import { Card } from "@/shared/ui/primitives/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/primitives/dialog";
import { Input } from "@/shared/ui/primitives/input";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/shared/ui/primitives/tabs";
import { cn } from "cn";

import {
  CATEGORY_LABELS,
  filterLibrary,
  filterOptions,
  formatDuration,
  LEVEL_LABELS,
  LIBRARY_CATEGORIES,
  type LibraryCategory,
  type TrainingLevel,
} from "../domain/library";
import type { PlayableEntry } from "./library-data";

const ALL = "all";

function FilterChip({ label, pressed, onToggle }: { label: string; pressed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3.5 font-display text-sm font-bold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        pressed ? "bg-secondary text-secondary-foreground" : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

// The video's cover from Bunny behind the play button; hidden when it cannot load.
function Cover({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a CDN thumbnail, no Next image optimizer needed
    <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
  );
}

function VideoCard({ item }: { item: PlayableEntry }) {
  const duration = formatDuration(item.video.durationSeconds);
  return (
    <li>
      <Card size="sm">
        <Dialog>
          <DialogTrigger
            render={
              <button
                type="button"
                aria-label={`Ver ${item.video.title}`}
                className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            }
          >
            {item.video.thumbnailUrl ? <Cover src={item.video.thumbnailUrl} /> : null}
            <span className="relative flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-card">
              <CirclePlayIcon aria-hidden="true" className="size-6" />
            </span>
            {duration ? <Badge variant="outline" className="absolute right-2.5 bottom-2.5">{duration}</Badge> : null}
          </DialogTrigger>
          <DialogContent closeLabel="Cerrar video">
            <DialogHeader>
              <DialogTitle>{item.video.title}</DialogTitle>
              <DialogDescription>{CATEGORY_LABELS[item.category]}</DialogDescription>
            </DialogHeader>
            <Player video={item.video} />
          </DialogContent>
        </Dialog>
        <div className="flex flex-col gap-2 px-(--card-spacing)">
          <h2 className="font-display text-lg font-bold">{item.video.title}</h2>
          <div className="flex flex-wrap gap-1.5">
            <Badge>{CATEGORY_LABELS[item.category]}</Badge>
            {item.level ? <Badge variant="muted">{LEVEL_LABELS[item.level]}</Badge> : null}
            {item.bodyZones.map((zone) => (
              <Badge key={zone} variant="outline">{zone}</Badge>
            ))}
            {item.conditions.map((condition) => (
              <Badge key={condition} variant="muted">{condition}</Badge>
            ))}
          </div>
          {item.whenToUseMd ? (
            <p className="text-sm text-muted-foreground">
              <strong className="font-semibold text-foreground">Cuándo usarlo:</strong> {item.whenToUseMd}
            </p>
          ) : null}
        </div>
      </Card>
    </li>
  );
}

export function LibraryBrowser({ items }: { items: PlayableEntry[] }) {
  const [category, setCategory] = useState<LibraryCategory | null>(null);
  const [level, setLevel] = useState<TrainingLevel | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [condition, setCondition] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const options = useMemo(() => filterOptions(items), [items]);
  const visible = useMemo(() => filterLibrary(items, { category, level, zone, condition, query }), [items, category, level, zone, condition, query]);
  const filtered = category !== null || level !== null || zone !== null || condition !== null || query.trim() !== "";
  const clear = () => {
    setCategory(null);
    setLevel(null);
    setZone(null);
    setCondition(null);
    setQuery("");
  };
  const toggle = <T,>(current: T | null, value: T, set: (next: T | null) => void) => set(current === value ? null : value);

  return (
    <Tabs value={category ?? ALL} onValueChange={(value) => setCategory(value === ALL ? null : (value as LibraryCategory))}>
      <div className="relative">
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Buscar en la biblioteca"
          placeholder="Buscar por molestia, zona o video..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="pl-10"
        />
      </div>
      <TabsList aria-label="Categorías de la biblioteca" className="overflow-x-auto">
        <TabsTab value={ALL} className="shrink-0">Todos</TabsTab>
        {LIBRARY_CATEGORIES.map((value) => (
          <TabsTab key={value} value={value} className="shrink-0 whitespace-nowrap">{CATEGORY_LABELS[value]}</TabsTab>
        ))}
      </TabsList>
      <div role="group" aria-label="Filtros rápidos" className="flex gap-2 overflow-x-auto pb-1">
        {options.levels.map((value) => (
          <FilterChip key={value} label={`Nivel: ${LEVEL_LABELS[value]}`} pressed={level === value} onToggle={() => toggle(level, value, setLevel)} />
        ))}
        {options.zones.map((value) => (
          <FilterChip key={value} label={`Zona: ${value}`} pressed={zone === value} onToggle={() => toggle(zone, value, setZone)} />
        ))}
        {options.conditions.map((value) => (
          <FilterChip key={value} label={`Condición: ${value}`} pressed={condition === value} onToggle={() => toggle(condition, value, setCondition)} />
        ))}
      </div>
      <TabsPanel value={category ?? ALL}>
        <p role="status" className="text-sm text-muted-foreground">
          {visible.length === 1 ? "1 video" : `${visible.length} videos`}
        </p>
        {visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="font-display text-lg font-bold">No hay videos con esos filtros</p>
            <Button type="button" variant="soft" size="touch" onClick={clear}>
              Quitar filtros
            </Button>
          </div>
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {visible.map((item) => (
                <VideoCard key={item.id} item={item} />
              ))}
            </ul>
            {filtered ? (
              <Button type="button" variant="soft" size="touch" onClick={clear}>
                Quitar filtros
              </Button>
            ) : null}
          </>
        )}
      </TabsPanel>
    </Tabs>
  );
}
