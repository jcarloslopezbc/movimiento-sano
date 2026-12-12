// The page the service worker shows when a page cannot load without a connection
// (odd/tasks/e20-offline-today.md S3, S5): Today opens from the phone's copy of her week (`/~hoy`
// reads the day from the URL); every other page shows the offline page. Not for other requests.
export function offlineFallbackFor(request: { destination: string; url: string }): "/~hoy" | "/~offline" | null {
  if (request.destination !== "document") return null;
  const { pathname } = new URL(request.url);
  return pathname === "/app" || pathname === "/app/" ? "/~hoy" : "/~offline";
}
