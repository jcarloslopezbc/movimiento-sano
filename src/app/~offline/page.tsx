import type { Metadata } from "next";

import { OfflineMessage } from "@/shared/ui/offline-message";

export const metadata: Metadata = {
  title: "Sin conexión",
};

// Precached by the service worker and shown when a page cannot load offline.
export default function Offline() {
  return <OfflineMessage />;
}
