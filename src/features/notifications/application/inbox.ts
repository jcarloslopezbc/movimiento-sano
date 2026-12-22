// Presentation of her inbox (T3): pure mapping and the short es-MX date each notice shows. The
// timezone is the app's (America/Mexico_City, the same the schedule and the database use), not the
// server's.

import { cdmxDayStart, cdmxLocal } from "../domain/schedule";

// The row of the inbox as the read query returns it.
export type InboxRow = {
  id: string;
  title: string;
  body: string;
  url: string;
  readAt: string | null;
  createdAt: string;
};

export type InboxItem = {
  id: string;
  title: string;
  body: string;
  url: string;
  read: boolean;
  dateLabel: string;
};

const TIME = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const DAY = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
});

const DAY_AND_YEAR = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const DAY_MS = 24 * 60 * 60 * 1000;

// "Hoy 12:10", "Ayer 23:45", "7 dic" and "2 ene 2025" for anything older.
export function formatNoticeDate(createdAt: string, now: Date): string {
  const date = new Date(createdAt);
  const nowDay = cdmxDayStart(now).getTime();
  const noticeDay = cdmxDayStart(date).getTime();
  const days = Math.round((nowDay - noticeDay) / DAY_MS);
  const time = TIME.format(date);
  if (days === 0) return `Hoy ${time}`;
  if (days === 1) return `Ayer ${time}`;
  const local = cdmxLocal(date);
  return local.year === cdmxLocal(now).year ? DAY.format(date) : DAY_AND_YEAR.format(date);
}

export function toInboxItems(rows: InboxRow[], now: Date): InboxItem[] {
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    url: row.url,
    read: row.readAt !== null,
    dateLabel: formatNoticeDate(row.createdAt, now),
  }));
}

export function unreadCountOf(rows: InboxRow[]): number {
  return rows.filter((row) => row.readAt === null).length;
}
