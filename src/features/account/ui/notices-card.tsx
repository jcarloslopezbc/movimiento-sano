import { BellIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/shared/ui/primitives/card";

// Her inbox row (push-notifications T10, L9): Avisos lives in her personal space, right after the
// block with her name. One row, the visual language of the other cards: bell, label, how much is
// waiting and the way in.
function unreadStatus(unreadCount: number | null): string {
  const unread = unreadCount ?? 0;
  if (unread === 0) return "Al día";
  // A count that could not be read (offline) counts as nothing waiting; singular and plural in es-MX.
  return unread === 1 ? "1 nuevo" : `${unread} nuevos`;
}

export function NoticesRow({ unreadCount }: { unreadCount: number | null }) {
  return (
    <Card>
      <CardContent>
        <Link
          href="/app/avisos"
          className="flex min-h-11 items-center justify-between gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
        >
          <span className="flex items-center gap-2 font-display text-xl font-bold">
            <BellIcon aria-hidden="true" className="size-5" />
            Avisos
          </span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            {unreadStatus(unreadCount)}
            <ChevronRightIcon aria-hidden="true" className="size-5" />
          </span>
        </Link>
      </CardContent>
    </Card>
  );
}
