import { Lock } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/shared/ui/primitives/card";

import { accessNotice, blockLabel, blockStatusLabel, dayLabel, presentOffer, previewSummary, weekLabel, type PreviewBlock, type StorefrontProgram } from "../domain/storefront";
import { PurchaseButtons } from "./purchase-buttons";

// The card of a program on sale (Stitch "Compra y Periodos"): shared by /app/compra and the Programas tab.
// What the program contains, all locked until she buys it (odd/tasks/e27-strength-launch.md S3):
// each block's name and goal, then its weeks with the name of each day. Names only.
function LockedPreview({ heading, blocks, level }: { heading: string; blocks: PreviewBlock[]; level: 2 | 3 }) {
  const Sub = level === 2 ? "h3" : "h4";
  const summary = previewSummary(blocks);
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <Sub className="flex items-center gap-2 text-base">
          <Lock aria-hidden="true" className="size-4 text-muted-foreground" />
          Contenido del programa <span className="text-sm font-normal text-muted-foreground">(se desbloquea al comprar)</span>
        </Sub>
        {summary ? <p className="text-sm text-muted-foreground">{summary}</p> : null}
        <ol aria-label={`Bloques de ${heading}`} className="flex flex-col gap-2">
          {blocks.map((block, index) => (
            <li key={block.position}>
              {/* The first block starts open so the breakdown reads as a list of weeks, not a closed fold. */}
              <details className="group rounded-lg border border-border px-3 py-2" open={index === 0}>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
                  <span>{blockLabel(block)}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
                    <Lock aria-hidden="true" className="size-3.5" />
                    Bloqueado
                  </span>
                </summary>
                <div className="flex flex-col gap-3 pb-2 pt-1 text-sm">
                  {block.goal ? <p className="whitespace-pre-line text-muted-foreground">{block.goal}</p> : null}
                  <ol aria-label={`Semanas del bloque ${block.position}`} className="flex flex-col gap-2">
                    {block.weeks.map((week) => (
                      <li key={week.position} className="flex flex-col gap-0.5">
                        <span className="font-semibold">{weekLabel(week)}</span>
                        {week.published && week.days.length > 0 ? (
                          <ul className="flex flex-col gap-0.5 text-muted-foreground">
                            {week.days.map((day) => (
                              <li key={day.index}>{dayLabel(day)}</li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>
              </details>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

// `level`: the heading level of the program's title (2 on its own page, 3 under a section heading).
// `openHref`: when given, a link to the program's own page (the syllabus outline, odd/tasks/program-syllabus.md).
export function ProgramCard({ program, transfersEnabled, today, level = 2, openHref }: { program: StorefrontProgram; transfersEnabled: boolean; today: string; level?: 2 | 3; openHref?: string }) {
  const Title = level === 2 ? "h2" : "h3";
  const Sub = level === 2 ? "h3" : "h4";
  const heading = program.title ?? "Programa disponible";
  const notice = accessNotice(program, today);
  return (
    <section aria-label={heading} className="flex flex-col gap-3">
      <Title className="text-xl">{heading}</Title>
      {/* Pre-sale (odd/tasks/e27-strength-launch.md S4): when access starts, for everyone. */}
      {notice ? <p className="text-sm font-semibold text-secondary-foreground">{notice}</p> : null}

      {/* The description and the locked breakdown are for programs she has not bought. */}
      {program.outline.length === 0 && program.description ? <p className="whitespace-pre-line text-sm text-muted-foreground">{program.description}</p> : null}
      {program.outline.length === 0 && program.preview.length > 0 ? <LockedPreview heading={heading} blocks={program.preview} level={level} /> : null}
      {openHref ? (
        <Link href={openHref} className="self-start text-sm font-semibold text-primary underline-offset-4 hover:underline">
          Abrir programa<span className="sr-only">: {heading}</span>
        </Link>
      ) : null}

      {program.outline.length > 0 ? (
        <Card size="sm">
          <CardContent>
            <ol aria-label={`Tus bloques de ${heading}`} className="flex flex-col gap-1 text-sm">
              {program.outline.map((block) => (
                <li key={block.position} className="flex justify-between gap-4">
                  <span>
                    Bloque {block.position}: {block.title}
                  </span>
                  <span className={block.unlocked ? "font-semibold text-secondary-foreground" : "text-muted-foreground"}>{blockStatusLabel(block)}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      {program.offers.length === 0 ? null : program.nextBlock === null ? (
        <p className="text-muted-foreground">Ya compraste todos los bloques de este programa.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Tu próxima compra empieza en el bloque {program.nextBlock}.</p>
          <ul aria-label={`Ofertas de ${heading}`} className="flex flex-col gap-3">
            {program.offers.map((offer) => {
              const view = presentOffer(offer, program);
              return (
                <li key={offer.id}>
                  <Card className="gap-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Sub className="text-base leading-snug">{offer.title}</Sub>
                        {view.includes ? <p className="text-sm text-muted-foreground">Incluye {view.includes}</p> : null}
                        <p className="text-sm text-muted-foreground">{view.access}</p>
                        {view.launchNote ? <p className="text-sm font-medium text-primary">{view.launchNote}</p> : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end">
                        {view.regularPrice ? (
                          <s className="text-sm text-muted-foreground tabular-nums">
                            <span className="sr-only">Antes </span>
                            {view.regularPrice}
                          </s>
                        ) : null}
                        <p className="text-right font-display text-xl font-bold text-primary tabular-nums">{view.price}</p>
                      </div>
                    </div>
                    <PurchaseButtons offerId={offer.id} offerTitle={offer.title} transfersEnabled={transfersEnabled} />
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
