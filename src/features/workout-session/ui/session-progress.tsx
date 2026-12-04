"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import { Progress } from "@/shared/ui/primitives/progress";

// Live "x/N series" counter of the Today header: each set row reports when it is saved or edited
// again, so the counter moves without waiting for a server round trip.

type SessionProgress = { saved: number; total: number; mark: (key: string, saved: boolean) => void };

const SessionProgressContext = createContext<SessionProgress | null>(null);

export function SessionProgressProvider({ total, savedKeys, children }: { total: number; savedKeys: string[]; children: React.ReactNode }) {
  const [saved, setSaved] = useState(() => new Set(savedKeys));
  const mark = useCallback((key: string, isSaved: boolean) => {
    setSaved((current) => {
      if (current.has(key) === isSaved) return current;
      const next = new Set(current);
      if (isSaved) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ saved: saved.size, total, mark }), [saved, total, mark]);
  return <SessionProgressContext.Provider value={value}>{children}</SessionProgressContext.Provider>;
}

// No-op outside a provider, so a set row can render on its own.
export function useMarkSet(): (key: string, saved: boolean) => void {
  return useContext(SessionProgressContext)?.mark ?? noop;
}

function noop() {}

export function SessionProgressBar() {
  const progress = useContext(SessionProgressContext);
  if (!progress || progress.total === 0) return null;
  const { saved, total } = progress;
  return (
    <div className="flex flex-col gap-2">
      <p className="self-end font-display text-sm font-bold text-secondary-foreground tabular-nums" aria-hidden="true">
        {saved}/{total} series
      </p>
      <Progress
        value={saved}
        max={total}
        aria-label="Series guardadas"
        aria-valuetext={`${saved} de ${total} series guardadas`}
        indicatorClassName="rainbow-bar"
      />
    </div>
  );
}
