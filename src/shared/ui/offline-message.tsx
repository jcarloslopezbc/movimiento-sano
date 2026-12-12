import Image from "next/image";

// The full-page "Sin conexión" message: the service worker's offline page, and the offline Today
// when the phone has no copy of her week (odd/tasks/e20-offline-today.md S3), inside the page's
// `<main>`. `children`: what she can do.
export function OfflineMessage({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12 text-center">
      {/* unoptimized: offline, only the precached file is available, not the image optimizer. */}
      <Image src="/brand/mark.png" alt="" width={301} height={310} unoptimized className="h-auto w-20" />
      <div className="flex max-w-sm flex-col gap-3">
        <h1 className="text-3xl">Sin conexión</h1>
        <p className="text-lg text-muted-foreground">No pudimos cargar esta página. Revisa tu conexión a internet e inténtalo de nuevo.</p>
      </div>
      {children}
    </div>
  );
}
