import type { Metadata } from "next";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { OfflineMessage } from "@/shared/ui/offline-message";
import { ReloadWhenOnline } from "@/shared/ui/reload-when-online";

export const metadata: Metadata = {
  title: "Sin conexión",
};

// Precached by the service worker and shown when a page cannot load offline. Today still opens from
// the phone (odd/tasks/e20-offline-today.md S5): a full page load, so the service worker serves it.
export default function Offline() {
  return (
    <main className="flex flex-1 flex-col">
      <OfflineMessage>
        {/* A plain link: a document request, which the service worker answers offline. */}
        <a href="/app" className={buttonVariants({ size: "lg" })}>
          Volver a Hoy
        </a>
      </OfflineMessage>
      {/* Back online: the page she asked for. */}
      <ReloadWhenOnline />
    </main>
  );
}
