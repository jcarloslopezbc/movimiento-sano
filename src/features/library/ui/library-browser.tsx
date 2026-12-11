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

import { filterLibrary, filterOptions, formatDuration, LEVEL_LABELS, type TrainingLevel } from "../domain/library";
import type { PlayableEntry, PlayableSection } from "./library-data";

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

// One card for a video item or an exercise: the cover opens the player in a dialog. An exercise
// shows its name, muscle groups and equipment, and its cues inside the dialog.
function EntryCard({ entry, categoryNames }: { entry: PlayableEntry; categoryNames: string[] }) {
  const duration = formatDuration(entry.video.durationSeconds);
  const title = entry.kind === "exercise" ? entry.name : entry.video.title;
  return (
    <li>
      <Card size="sm">
        <Dialog>
          <DialogTrigger
            render={
              <button
                type="button"
                aria-label={`Ver ${title}`}
                className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            }
          >
            {entry.video.thumbnailUrl ? <Cover src={entry.video.thumbnailUrl} /> : null}
            <span className="relative flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-card">
              <CirclePlayIcon aria-hidden="true" className="size-6" />
            </span>
            {duration ? <Badge variant="outline" className="absolute right-2.5 bottom-2.5">{duration}</Badge> : null}
          </DialogTrigger>
          <DialogContent closeLabel="Cerrar video">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{categoryNames.join(", ")}</DialogDescription>
            </DialogHeader>
            <Player video={{ ...entry.video, title }} />
            {entry.kind === "exercise" && entry.cuesMd ? (
              <p className="text-sm whitespace-pre-line text-muted-foreground">
                <strong className="font-semibold text-foreground">Indicaciones:</strong> {entry.cuesMd}
              </p>
            ) : null}
          </DialogContent>
        </Dialog>
        <div className="flex flex-col gap-2 px-(--card-spacing)">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <div className="flex flex-wrap gap-1.5">
            {categoryNames.map((name) => (
              <Badge key={name}>{name}</Badge>
            ))}
            {entry.kind === "video" ? (
              <>
                {entry.level ? <Badge variant="muted">{LEVEL_LABELS[entry.level]}</Badge> : null}
                {entry.bodyZones.map((zone) => (
                  <Badge key={zone} variant="outline">{zone}</Badge>
                ))}
                {entry.conditions.map((condition) => (
                  <Badge key={condition} variant="muted">{condition}</Badge>
                ))}
              </>
            ) : (
              <>
                {entry.muscleGroups.map((group) => (
                  <Badge key={group} variant="outline">{group}</Badge>
                ))}
                {entry.equipment.map((item) => (
                  <Badge key={item} variant="muted">{item}</Badge>
                ))}
              </>
            )}
          </div>
          {entry.kind === "video" && entry.whenToUseMd ? (
            <p className="text-sm text-muted-foreground">
              <strong className="font-semibold text-foreground">Cuándo usarlo:</strong> {entry.whenToUseMd}
            </p>
          ) : null}
        </div>
      </Card>
    </li>
  );
}

export function LibraryBrowser({ sections }: { sections: PlayableSection[] }) {
  const [category, setCategory] = useState<string | null>(null);
  const [level, setLevel] = useState<TrainingLevel | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [condition, setCondition] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // "Todos" lists each entry once (in the order of the first category that has it); a category tab
  // keeps that category's own order.
  const items = useMemo(() => {
    const seen = new Map<string, PlayableEntry>();
    for (const entry of sections.flatMap((section) => section.entries)) {
      const key = `${entry.kind}:${entry.id}`;
      if (!seen.has(key)) seen.set(key, entry);
    }
    return [...seen.values()];
  }, [sections]);
  const categoryNames = useMemo(() => new Map(sections.map((section) => [section.category.id, section.category.name])), [sections]);
  const namesOf = (entry: PlayableEntry) => entry.categoryIds.flatMap((id) => categoryNames.get(id) ?? []);
  const options = useMemo(() => filterOptions(items), [items]);
  const source = useMemo(() => (category ? (sections.find((section) => section.category.id === category)?.entries ?? []) : items), [sections, items, category]);
  const visible = useMemo(
    () => filterLibrary(source, { categoryId: category, level, zone, condition, query }),
    [source, category, level, zone, condition, query],
  );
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
    <Tabs value={category ?? ALL} onValueChange={(value) => setCategory(value === ALL ? null : value)}>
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
        {sections.map(({ category: { id, name } }) => (
          <TabsTab key={id} value={id} className="shrink-0 whitespace-nowrap">{name}</TabsTab>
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
          {visible.length === 1 ? "1 resultado" : `${visible.length} resultados`}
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
              {visible.map((entry) => (
                <EntryCard key={`${entry.kind}:${entry.id}`} entry={entry} categoryNames={namesOf(entry)} />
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
