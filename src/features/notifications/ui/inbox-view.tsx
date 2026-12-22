import { BellOffIcon } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { InboxItem } from "../application/inbox";
import { markAllNotificationsReadAction } from "./actions";
import { NoticeLink } from "./notice-link";

// Her inbox (push-notifications S1): the source of truth of every notice. The push on the lock
// screen is only the bell; what she missed is always here.

export function InboxScreen({ items, unreadCount }: { items: InboxItem[]; unreadCount: number }) {
  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 text-center">
          <BellOffIcon aria-hidden="true" className="size-6 text-muted-foreground" />
          <p className="font-display font-bold">Todo tranquilo</p>
          <p className="text-sm text-muted-foreground">
            Te avisamos aquí cuando tengas algo pendiente en tu programa.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <>
      {unreadCount > 0 ? (
        <form action={markAllNotificationsReadAction} className="flex justify-end">
          <Button type="submit" variant="ghost" size="sm">
            Marcar todas como leídas
          </Button>
        </form>
      ) : null}
      <ul className="flex flex-col divide-y">
        {items.map((item) => (
          <li key={item.id} className="py-3 first:pt-0">
            <NoticeLink id={item.id} url={item.url} read={item.read}>
              <span aria-hidden="true" className="pt-2">
                <span
                  className={`block size-2 rounded-full ${item.read ? "bg-transparent" : "bg-primary"}`}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={`font-display font-bold ${item.read ? "text-muted-foreground" : ""}`}>
                    {item.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{item.dateLabel}</span>
                </span>
                <span className="text-sm text-muted-foreground">{item.body}</span>
              </span>
              {!item.read ? <span className="sr-only">Sin leer</span> : null}
            </NoticeLink>
          </li>
        ))}
      </ul>
    </>
  );
}
