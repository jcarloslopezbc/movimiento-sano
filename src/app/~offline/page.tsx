import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Sin conexión",
};

// Precached by the service worker and shown when a page cannot load offline.
export default function Offline() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
      {/* unoptimized: offline, only the precached file is available, not the image optimizer. */}
      <Image
        src="/brand/mark.png"
        alt=""
        width={301}
        height={310}
        unoptimized
        className="h-auto w-20"
      />
      <div className="flex max-w-sm flex-col gap-3">
        <h1 className="text-3xl">Sin conexión</h1>
        <p className="text-lg text-muted-foreground">
          No pudimos cargar esta página. Revisa tu conexión a internet e
          inténtalo de nuevo.
        </p>
      </div>
    </main>
  );
}
