"use client";

import { useEffect, useState } from "react";

// A page the service worker served without a connection (`/~offline`, Today offline) reloads into the
// real page when the connection returns. `pending`: things on the page a reload would lose (sets she
// typed and has not saved); the reload waits for them, and `waitingNotice` says why.
export function ReloadWhenOnline({ pending = 0, waitingNotice }: { pending?: number; waitingNotice?: string }) {
  const [back, setBack] = useState(false);

  useEffect(() => {
    const onOnline = () => setBack(true);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    if (back && pending === 0) window.location.reload();
  }, [back, pending]);

  if (!back || pending === 0 || !waitingNotice) return null;
  return (
    <p role="status" className="rounded-xl bg-success p-3 text-sm font-semibold text-success-foreground">
      {waitingNotice}
    </p>
  );
}
