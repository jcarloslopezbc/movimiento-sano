import "server-only";

import { connection } from "next/server";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { toInboxItems, unreadCountOf, type InboxItem, type InboxRow } from "../application/inbox";

// The student's own inbox (push-notifications S1): the latest 50 notices and the exact number of
// unread ones (not just among those 50). Read through her session client, so Row Level Security
// only ever shows her rows.

export type InboxPage = { items: InboxItem[]; unreadCount: number };

export const INBOX_LIMIT = 50;

async function listRows(supabase: Awaited<ReturnType<typeof createServerSupabase>>): Promise<InboxRow[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, title, body, url, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(INBOX_LIMIT);
  if (error) throw new Error(`inbox read failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    body: row.body as string,
    url: row.url as string,
    readAt: (row.read_at as string | null) ?? null,
    createdAt: row.created_at as string,
  }));
}

export async function loadInbox(): Promise<InboxPage> {
  const supabase = await createServerSupabase();
  const rows = await listRows(supabase);
  // The inbox and the nav badge must agree even when an unread notice is older than the newest 50
  // rows (T3 R3-004/R4-003): the count is the same exact query the badge reads, not the fetched
  // rows. If that query fails, the page stays alive with the count of the rows it did read.
  const exactUnread = await exactUnreadCount(supabase);
  if (exactUnread === null) {
    console.error("[notifications] inbox unread count failed, falling back to the latest rows");
  }
  return {
    items: toInboxItems(rows, new Date()),
    unreadCount: exactUnread ?? unreadCountOf(rows),
  };
}

// The exact number of unread notices, whatever their age: the one query both the nav badge and the
// inbox read, so they never disagree. Null when the count cannot be read.
async function exactUnreadCount(supabase: Awaited<ReturnType<typeof createServerSupabase>>): Promise<number | null> {
  try {
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    if (error) return null;
    return count ?? 0;
  } catch (error) {
    // A rejected query must not take the inbox down: the caller falls back to the rows it read.
    console.error("[notifications] unread count query rejected", error);
    return null;
  }
}

// Only the number the bottom tab badge shows; null when it cannot be read, so the shell never
// breaks over the badge. connection() first: it bails out of prerendering before cookies() is
// touched, so a Suspense boundary around the badge never blocks the shell of any /app screen.
export async function loadUnreadCount(): Promise<number | null> {
  // Outside the try on purpose: at prerender time connection() must bail out to React, not be
  // swallowed into a null count with a console error.
  await connection();
  try {
    const supabase = await createServerSupabase();
    return await exactUnreadCount(supabase);
  } catch (error) {
    console.error("[notifications] unread count failed", error);
    return null;
  }
}
