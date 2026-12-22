"use client";

import Link from "next/link";

import { markNotificationReadAction } from "./actions";

// Tapping a notice opens its screen and marks it read. The action rides along with the
// navigation: the inbox row stays her source of truth even if the request dies.
export function NoticeLink({
  id,
  url,
  read,
  children,
}: {
  id: string;
  url: string;
  read: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={url}
      className="-mx-2 flex items-start gap-3 rounded-lg px-2 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
      onClick={read ? undefined : () => void markNotificationReadAction(id).catch(() => undefined)}
    >
      {children}
    </Link>
  );
}
