// Parsing of the push payload and of the url a notification tap may open (T3). Pure so the
// service worker's decisions are testable outside the browser; the worker bundles this file, so
// it imports nothing server-only or from Node.

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string | null;
  notificationId: string | null;
};

// Shown when the payload never arrives or cannot be understood: the inbox (source of truth)
// always has the real notice, this is only the bell.
export const GENERIC_PAYLOAD: PushPayload = {
  title: "Movimiento Sano",
  body: "Tienes un aviso nuevo en tu app.",
  url: "/app",
  tag: null,
  notificationId: null,
};

const TITLE_MAX = 90;
const BODY_MAX = 240;
const TAG_MAX = 200;
const ID_MAX = 100;

// The sender only ever writes app paths (the inbox url column enforces it), so the payload
// carries a path, never another site.
export function isAppNoticePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\/(app|admin)(\/|\?|#|$)/.test(value) &&
    // No ".." tricks: the path must name a real screen of the app.
    !value.includes("..")
  );
}

function text(value: unknown, max: number, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : fallback;
}

function optionalText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export function parsePushPayload(raw: string | null | undefined): PushPayload {
  if (!raw) return GENERIC_PAYLOAD;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return GENERIC_PAYLOAD;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return GENERIC_PAYLOAD;
  const record = data as Record<string, unknown>;
  return {
    title: text(record.title, TITLE_MAX, GENERIC_PAYLOAD.title),
    body: text(record.body, BODY_MAX, GENERIC_PAYLOAD.body),
    url: isAppNoticePath(record.url) ? record.url : GENERIC_PAYLOAD.url,
    tag: optionalText(record.tag, TAG_MAX),
    notificationId: optionalText(record.notificationId, ID_MAX),
  };
}

// The tap may only open a screen of this app on this origin: same-origin app paths, resolved and
// normalized. Anything else (another origin, protocol-relative, a login page) opens nothing.
export function noticeTargetUrl(raw: unknown, origin: string): string | null {
  if (typeof raw !== "string") return null;
  // Only a path of this site or an absolute url of this site; relative junk ("app/x") is refused,
  // it never comes from the sender.
  let url: URL;
  try {
    url = raw.startsWith("/") ? new URL(raw, origin) : new URL(raw);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (!isAppNoticePath(url.pathname)) return null;
  return url.toString();
}
