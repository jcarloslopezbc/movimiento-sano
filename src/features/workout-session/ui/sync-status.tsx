"use client";

import { Badge } from "@/shared/ui/primitives/badge";

import { useOfflineSync } from "./offline-sync";

// The header pill of the Stitch design: whether her sets reached the server (S5).
export function SyncStatus() {
  const { online, pending, notice } = useOfflineSync();
  const [variant, label] = notice
    ? (["warning", "Sesión terminada"] as const)
    : !online
      ? (["warning", pending > 0 ? "Sin conexión · Guardado en el teléfono" : "Sin conexión"] as const)
      : pending > 0
        ? (["muted", "Enviando…"] as const)
        : (["success", "Sincronizado"] as const);
  return (
    <Badge role="status" variant={variant} className="gap-1.5">
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {label}
    </Badge>
  );
}

// What she has to do when the queue cannot go on without her (her session ended).
export function SyncNotice() {
  const { notice } = useOfflineSync();
  if (!notice) return null;
  return (
    <p role="alert" className="rounded-xl bg-warning p-3 text-sm font-semibold text-warning-foreground">
      {notice} Tus series siguen guardadas en este teléfono y se enviarán cuando vuelvas a entrar.
    </p>
  );
}
