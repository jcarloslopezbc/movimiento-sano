import { syllabusStateLabel, type Syllabus, type SyllabusState } from "../domain/syllabus";

// Colour of each state; the label text always travels with it, so the state is never colour-only.
const STATE_CLASS: Record<SyllabusState, string> = {
  // Brand red for "En curso", the same accent the app uses for where she stands.
  current: "text-primary",
  available: "text-secondary-foreground",
  upcoming: "text-muted-foreground",
  locked: "text-muted-foreground",
};

// One block of the syllabus: a native `<details>` fold (no client JS) with the block's number,
// title and state chip, and its weeks 1..n with their state and the week's theme when she may
// read it (odd/tasks/program-syllabus.md S2, S3).
function SyllabusBlockItem({ block, open }: { block: Syllabus["blocks"][number]; open: boolean }) {
  return (
    <li>
      <details className="group rounded-lg border border-border px-3 py-2" open={open}>
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
          <span>
            Bloque {block.position}: {block.title}
          </span>
          <span className={`shrink-0 text-xs font-normal ${STATE_CLASS[block.state]}`}>{syllabusStateLabel(block.state)}</span>
        </summary>
        <ol aria-label={`Semanas del bloque ${block.position}`} className="flex flex-col gap-2 pb-2 pt-1 text-sm">
          {block.weeks.map((week) => (
            <li key={week.position} className="flex flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span className="font-semibold">Semana {week.position}</span>
                <span className={`text-xs font-normal ${STATE_CLASS[week.state]}`}>{syllabusStateLabel(week.state)}</span>
              </span>
              {week.focusMd ? <p className="text-sm text-muted-foreground">{week.focusMd}</p> : null}
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

// The whole syllabus: every block listed, hers open by default. `openAll` spreads every fold, for
// the program page where nothing stays hidden behind a click.
export function Syllabus({ syllabus, openAll = false, heading }: { syllabus: Syllabus; openAll?: boolean; heading: string }) {
  return (
    <ol aria-label={`Bloques de ${heading}`} className="flex flex-col gap-2">
      {syllabus.blocks.map((block) => (
        <SyllabusBlockItem key={block.position} block={block} open={openAll || block.position === syllabus.currentBlockPosition} />
      ))}
    </ol>
  );
}

// The collapsible "Ver programa completo" of a card (S1, S5): always collapsed, so the syllabus
// never pushes the actions down until she asks for it.
export function SyllabusDisclosure({ syllabus, heading }: { syllabus: Syllabus; heading: string }) {
  if (syllabus.blocks.length === 0) return null;
  return (
    <details className="group rounded-lg border border-border px-3 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">Ver programa completo</summary>
      <div className="pb-1 pt-1">
        <Syllabus syllabus={syllabus} heading={heading} />
      </div>
    </details>
  );
}
