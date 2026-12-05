"use client";

import { Button } from "@/shared/ui/primitives/button";

export type ProposalState = { phase: "idle" | "busy" | "done"; result?: string };

// S6: a change the assistant proposes. Nothing runs until the coach presses "Confirmar"; after a
// decision both buttons stay disabled and the outcome shows.
export function ProposalCard({
  summary,
  state,
  onDecide,
}: {
  summary: string;
  state: ProposalState;
  onDecide: (decision: "confirm" | "reject") => void;
}) {
  const locked = state.phase !== "idle";
  return (
    <div role="group" aria-label="Propuesta del asistente" className="flex max-w-xl flex-col gap-3 rounded-lg border-2 border-primary/40 bg-card p-4">
      <p className="text-sm font-bold text-muted-foreground">Propuesta, pendiente de tu confirmación</p>
      <p>{summary}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={locked} onClick={() => onDecide("confirm")}>
          Confirmar
        </Button>
        <Button type="button" variant="outline" disabled={locked} onClick={() => onDecide("reject")}>
          Descartar
        </Button>
      </div>
      {state.result ? (
        <p role="status" className="text-sm font-semibold">
          {state.result}
        </p>
      ) : null}
    </div>
  );
}
