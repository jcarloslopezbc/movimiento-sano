import { describe, expect, it } from "vitest";

import { formatNoticeDate, toInboxItems, unreadCountOf, type InboxRow } from "./inbox";

// Mexico City, UTC-6 all year (the app's timezone, src/features/notifications/domain/schedule.ts).
const NOW = new Date("2026-12-22T20:30:00Z"); // 14:30 in Mexico City, a Tuesday.

function row(overrides: Partial<InboxRow> = {}): InboxRow {
  return {
    id: "0b6c8e42-1f2a-4c3d-9e5f-6a7b8c9d0e1f",
    title: "Pago confirmado",
    body: "Tu programa ya está activo.",
    url: "/app",
    readAt: null,
    createdAt: "2026-12-22T18:10:00Z",
    ...overrides,
  };
}

describe("formatNoticeDate", () => {
  it("shows the time for a notice of today", () => {
    // 12:10 Mexico City, today.
    expect(formatNoticeDate("2026-12-22T18:10:00Z", NOW)).toBe("Hoy 12:10");
  });

  it("shows yesterday for the previous day", () => {
    // 23:45 of Monday 21 in Mexico City.
    expect(formatNoticeDate("2026-12-22T05:45:00Z", NOW)).toBe("Ayer 23:45");
  });

  it("shows the short date for an older notice of this year", () => {
    expect(formatNoticeDate("2026-12-07T16:00:00Z", NOW)).toBe("7 dic");
  });

  it("adds the year for a notice from another year", () => {
    expect(formatNoticeDate("2025-01-02T16:00:00Z", NOW)).toBe("2 ene 2025");
  });
});

describe("toInboxItems", () => {
  it("maps the rows the inbox needs, newest first as they arrive", () => {
    const items = toInboxItems(
      [
        row({ id: "a", createdAt: "2026-12-22T18:10:00Z" }),
        row({
          id: "b",
          title: "Revisión lista",
          body: "Tu coach respondió tu técnica.",
          url: "/app/revisiones",
          readAt: "2026-12-21T10:00:00Z",
          createdAt: "2026-12-20T15:00:00Z",
        }),
      ],
      NOW,
    );
    expect(items).toEqual([
      {
        id: "a",
        title: "Pago confirmado",
        body: "Tu programa ya está activo.",
        url: "/app",
        read: false,
        dateLabel: "Hoy 12:10",
      },
      {
        id: "b",
        title: "Revisión lista",
        body: "Tu coach respondió tu técnica.",
        url: "/app/revisiones",
        read: true,
        dateLabel: "20 dic",
      },
    ]);
  });

  it("keeps an unread notice even when read_at is missing", () => {
    const [item] = toInboxItems([row()], NOW);
    expect(item!.read).toBe(false);
  });
});

describe("unreadCountOf", () => {
  it("counts the rows without read_at", () => {
    expect(
      unreadCountOf([row(), row({ id: "b", readAt: "2026-12-21T10:00:00Z" }), row({ id: "c" })]),
    ).toBe(2);
    expect(unreadCountOf([])).toBe(0);
  });
});
