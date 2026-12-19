import { CheckCircle2Icon, LockIcon, LockKeyholeIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/shared/ui/primitives/badge";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";
import { Progress } from "@/shared/ui/primitives/progress";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/shared/ui/primitives/tabs";

import type { BlockMapEntry } from "../domain/block-map";
import { LoadChart } from "./load-chart";
import type { ProgressPage } from "./progress-data";

// The progress screen (odd/tasks/e8-progress.md S6), laid out after the Stitch design "Mi Progreso y
// Mapa de Bloques": header with two tabs, KPI cards, load chart and record, and the map of blocks.

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatDate = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl">Mi progreso</h1>
        <p className="font-display text-lg font-bold">{title}</p>
        {children}
      </CardContent>
    </Card>
  );
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function Kpis({ progress }: { progress: Extract<ProgressPage, { status: "ready" }> }) {
  const { adherence, records } = progress;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Card role="region" aria-label="Adherencia del bloque">
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm font-medium text-muted-foreground">Adherencia del bloque</p>
          {adherence.percent === null ? (
            <p className="text-muted-foreground">Aún no hay sesiones de tu rutina para medir.</p>
          ) : (
            <>
              <p className="font-display text-4xl font-bold tabular-nums">{adherence.percent}%</p>
              <Progress value={adherence.percent} aria-label="Adherencia del bloque" indicatorClassName="rainbow-bar" className="[&_[data-slot=progress-track]]:h-2.5" />
              <p className="text-sm text-muted-foreground">
                {adherence.completed}/{adherence.prescribed} sesiones
              </p>
            </>
          )}
        </CardContent>
      </Card>
      <Card role="region" aria-label="Récords personales">
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm font-medium text-muted-foreground">Récords personales</p>
          <p className="font-display text-4xl font-bold text-primary tabular-nums">{plural(records.records.length, "PR", "PRs")}</p>
          <p className="text-sm text-muted-foreground">En este bloque {records.setInCurrentBlock}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function BlockCard({ block, weeksPerBlock }: { block: Exclude<BlockMapEntry, { status: "not_purchased" }>; weeksPerBlock: number }) {
  const title = (
    <div className="flex min-w-0 flex-col">
      <h3 className="font-display text-base font-bold">Bloque {block.position}</h3>
      <p className="text-sm text-muted-foreground">{block.title}</p>
    </div>
  );
  switch (block.status) {
    case "completed":
      return (
        <li>
          <Card size="sm">
            <CardContent className="flex items-center justify-between gap-3">
              {title}
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge variant="success">
                  <CheckCircle2Icon aria-hidden="true" />
                  Completado
                </Badge>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {block.done}/{block.prescribed} sesiones
                </p>
              </div>
            </CardContent>
          </Card>
        </li>
      );
    case "current":
      return (
        <li>
          <Card size="sm" className="ring-2 ring-primary">
            <CardContent className="flex items-center justify-between gap-3">
              {title}
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge>Actual</Badge>
                <p className="text-sm font-medium">Semana {block.weekInBlock} de {weeksPerBlock} · En curso</p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {block.done}/{block.prescribed} sesiones
                </p>
              </div>
            </CardContent>
          </Card>
        </li>
      );
    case "locked":
      return (
        <li>
          <Card size="sm">
            <CardContent className="flex items-center justify-between gap-3">
              {title}
              <div className="flex shrink-0 items-center gap-2 text-right">
                <LockKeyholeIcon aria-hidden="true" className="size-5 text-muted-foreground" />
                <p className="text-sm font-medium">
                  {block.opensAfterBlock === null ? "Tu coach te lo abrirá" : `Se abre al terminar el bloque ${block.opensAfterBlock}`}
                </p>
              </div>
            </CardContent>
          </Card>
        </li>
      );
  }
}

function BlockMap({ blocks, weeksPerBlock }: { blocks: BlockMapEntry[]; weeksPerBlock: number }) {
  const items: React.ReactNode[] = [];
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index]!;
    if (block.status !== "not_purchased") {
      items.push(<BlockCard key={block.position} block={block} weeksPerBlock={weeksPerBlock} />);
      index += 1;
      continue;
    }
    // Consecutive blocks she has not bought share one card.
    const run: number[] = [];
    while (index < blocks.length && blocks[index]!.status === "not_purchased") run.push(blocks[index++]!.position);
    const label = run.length === 1 ? `Bloque ${run[0]}` : `Bloques ${run[0]} al ${run.at(-1)}`;
    items.push(
      <li key={`closed-${run[0]}`}>
        <Card size="sm" className="bg-muted/60 shadow-none">
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <LockIcon aria-hidden="true" className="size-5 text-muted-foreground" />
              <div className="flex flex-col">
                <h3 className="font-display text-base font-bold">{label}</h3>
                <p className="text-sm text-muted-foreground">Aún no los tienes.</p>
              </div>
            </div>
            <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "touch" })}>
              Comprar más bloques
            </Link>
          </CardContent>
        </Card>
      </li>,
    );
  }
  return <ol aria-label="Bloques del programa" className="flex flex-col gap-3">{items}</ol>;
}

export function ProgressView({ progress }: { progress: ProgressPage }) {
  if (progress.status === "no_enrollment") {
    return (
      <Message title="Aún no tienes un programa">
        <p className="text-muted-foreground">Elige tu programa para empezar a ver tu progreso.</p>
        <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
          Comprar un programa
        </Link>
      </Message>
    );
  }
  if (progress.status === "not_started") {
    return (
      <Message title={progress.programTitle}>
        <p className="text-muted-foreground">Tu programa empieza el {formatDate(progress.startsOn)}. Aquí verás tu progreso cuando comiences.</p>
      </Message>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">
          {progress.programTitle} · Bloque {progress.blockPosition} en curso
        </p>
        <h1 className="text-3xl">Mi progreso</h1>
      </header>
      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTab value="summary">Resumen y marcas</TabsTab>
          <TabsTab value="blocks">Mapa de bloques ({progress.blocks.length})</TabsTab>
        </TabsList>
        <TabsPanel value="summary">
          <Kpis progress={progress} />
          <LoadChart series={progress.weeklyTop} records={progress.records.records} today={progress.today} />
        </TabsPanel>
        <TabsPanel value="blocks">
          <BlockMap blocks={progress.blocks} weeksPerBlock={progress.weeksPerBlock} />
        </TabsPanel>
      </Tabs>
    </div>
  );
}
