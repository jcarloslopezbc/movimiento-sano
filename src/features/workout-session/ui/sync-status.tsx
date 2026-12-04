"use client";

import { Badge } from "@/shared/ui/primitives/badge";

import { useOfflineSync } from "./offline-sync";

// The header pill of the Stitch design: whether her sets reached the server (S5).
export function SyncStatus() {
  const { online, pending } = useOfflineSync();
  const [variant, label] = !online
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
