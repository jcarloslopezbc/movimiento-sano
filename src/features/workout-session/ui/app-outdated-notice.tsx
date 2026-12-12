"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { appOutdated } from "../infrastructure/offline-database";

// After a deploy another tab upgraded the phone's database: this page runs the older app and can no
// longer store sets there until it reloads (odd/tasks/e20-offline-today.md L25). She reloads when
// she is ready, so her rest timer and what she typed are not lost without warning.
export function AppOutdatedNotice() {
  const outdated = useSyncExternalStore(appOutdated.subscribe, appOutdated.isOutdated, () => false);
  if (!outdated) return null;
  return (
    <div role="alert" className="fixed inset-x-4 top-4 z-40 mx-auto flex max-w-2xl items-center justify-between gap-3 rounded-xl bg-foreground p-3 text-sm font-semibold text-background shadow-raised">
      <span>Hay una versión nueva de la app. Actualiza para seguir guardando tus series.</span>
      <Button type="button" size="sm" variant="secondary" onClick={() => window.location.reload()}>
        Actualizar
      </Button>
    </div>
  );
}
