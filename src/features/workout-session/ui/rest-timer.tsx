"use client";

import { HourglassIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { adjustRest, formatClock, remainingSeconds, type RestTimer, startRest } from "./rest-and-tempo";

// Rest timer of the Today screen (odd/tasks/e5-workout-session.md S4): saving a set starts the
// exercise's rest; the bar at the bottom counts it down and lets her add, take off or skip time.

type RestTimerState = {
  timer: RestTimer | null;
  now: number;
  start: (restSeconds: number) => void;
  adjust: (deltaSeconds: number) => void;
  skip: () => void;
  finished: boolean;
};

const RestTimerContext = createContext<RestTimerState | null>(null);

const TICK_MS = 250;

export function RestTimerProvider({ children }: { children: React.ReactNode }) {
  const [timer, setTimer] = useState<RestTimer | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!timer) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (remainingSeconds(timer, current) === 0) {
        setTimer(null);
        setFinished(true);
        navigator.vibrate?.(300);
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [timer]);

  const start = useCallback((restSeconds: number) => {
    const current = Date.now();
    setNow(current);
    setFinished(false);
    setTimer(startRest(restSeconds, current));
  }, []);
  const adjust = useCallback((deltaSeconds: number) => {
    const current = Date.now();
    setNow(current);
    setTimer((existing) => (existing ? adjustRest(existing, deltaSeconds, current) : existing));
  }, []);
  const skip = useCallback(() => {
    setTimer(null);
    setFinished(false);
  }, []);

  const value = useMemo(() => ({ timer, now, start, adjust, skip, finished }), [timer, now, start, adjust, skip, finished]);
  return <RestTimerContext.Provider value={value}>{children}</RestTimerContext.Provider>;
}

// No-op outside a provider, so a set row can render on its own.
export function useStartRest(): (restSeconds: number) => void {
  return useContext(RestTimerContext)?.start ?? noop;
}

function noop() {}

export function RestTimerBar() {
  const rest = useContext(RestTimerContext);
  if (!rest) return null;
  const remaining = rest.timer ? remainingSeconds(rest.timer, rest.now) : 0;
  return (
    <>
      {/* Announced once, when the rest is over; the countdown itself is not read out every second. */}
      <p aria-live="polite" className="sr-only">
        {rest.finished ? "Descanso terminado. ¡A la siguiente serie!" : ""}
      </p>
      {rest.timer ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
              <HourglassIcon aria-hidden="true" className="size-4.5" />
            </span>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-muted-foreground">Descanso</span>
              <span role="timer" aria-label="Descanso restante" className="font-display text-lg leading-tight font-bold tabular-nums">
                {formatClock(remaining)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="soft" size="touch" aria-label="Quitar 15 segundos" onClick={() => rest.adjust(-15)}>
              -15 s
            </Button>
            <Button type="button" variant="soft" size="touch" aria-label="Agregar 15 segundos" onClick={() => rest.adjust(15)}>
              +15 s
            </Button>
            <Button type="button" variant="soft" size="touch" onClick={rest.skip}>
              Saltar
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
