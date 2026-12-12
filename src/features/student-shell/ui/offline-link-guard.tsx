"use client";

import { useEffect, useState } from "react";

import { needsConnection } from "./student-nav-paths";

export const OFFLINE_NOTICE = "Sin conexión. Vuelve a Hoy para seguir tu rutina; tus registros están guardados en el teléfono.";

const SHOWN_MS = 6000;

// Offline, the bottom tabs and the links to the other screens of the app do not navigate; she is told
// to go back to Today, which opens from the phone (odd/tasks/e20-offline-today.md S5). One listener
// for the whole page, before the links' own handlers.
export function OfflineLinkGuard() {
  // Counts the blocked taps: each one shows the notice for its full time.
  const [blocked, setBlocked] = useState(0);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || !needsConnection(new URL(link.href, window.location.href), window.location.origin)) return;
      event.preventDefault();
      setBlocked((count) => count + 1);
      setShown(true);
    };
    const onOnline = () => setShown(false);
    document.addEventListener("click", onClick, true);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    if (blocked === 0) return;
    const id = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(id);
  }, [blocked]);

  if (!shown) return null;
  return (
    <p
      role="alert"
      className="fixed inset-x-4 bottom-[calc(var(--student-nav-height)+0.75rem)] z-40 mx-auto max-w-2xl rounded-xl bg-foreground p-3 text-center text-sm font-semibold text-background shadow-raised"
    >
      {OFFLINE_NOTICE}
    </p>
  );
}
