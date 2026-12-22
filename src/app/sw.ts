/// <reference lib="esnext" />
/// <reference lib="webworker" />
// Service worker source, bundled into public/sw.js by scripts/build-sw.ts after `next build`.
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

import { offlineFallbackFor } from "../shared/infrastructure/offline-fallback";
import { noticeTargetUrl, parsePushPayload } from "../features/notifications/domain/push-payload";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Replaced with the precache manifest at build time.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Session-dependent pages and other origins (Supabase API) must never be cached:
// a shared phone must not show the previous student's data after sign-out.
const PRIVATE_PATHS = ["/app", "/login", "/auth"];
const isPrivatePath = (pathname: string) =>
  PRIVATE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

const neverCache: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && isPrivatePath(url.pathname),
    handler: new NetworkOnly(),
  },
  { matcher: ({ sameOrigin }) => !sameOrigin, handler: new NetworkOnly() },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [...neverCache, ...defaultCache],
  // A page that cannot load offline: Today opens from the phone's copy of her week, any other
  // page shows the offline page (odd/tasks/e20-offline-today.md S3, S5).
  fallbacks: {
    entries: [
      {
        url: "/~hoy",
        matcher({ request }) {
          return offlineFallbackFor(request) === "/~hoy";
        },
      },
      {
        url: "/~offline",
        matcher({ request }) {
          return offlineFallbackFor(request) === "/~offline";
        },
      },
    ],
  },
});

serwist.addEventListeners();

// Push notices (push-notifications T3): the bell of her inbox, never its source of truth. The
// payload is parsed defensively so a malformed push shows a generic notice instead of throwing in
// the phone's worker.
self.addEventListener("push", (event: PushEvent) => {
  const payload = parsePushPayload(event.data?.text());
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      // Only re-alert when the sender tagged the notice, so a repeated fact replaces its
      // previous bell instead of piling up silently.
      ...(payload.tag ? { tag: payload.tag, renotify: true } : {}),
      data: { url: payload.url, notificationId: payload.notificationId },
    }),
  );
});

// Tapping the notice opens the screen where she acts: same-origin app paths only, her existing
// window navigated there, or a new one. Anything else just closes the notification.
self.addEventListener("notificationclick", (event: NotificationEvent) => {
  const raw = (event.notification.data as { url?: unknown } | undefined)?.url;
  event.notification.close();
  event.waitUntil(openNotice(raw));
});

async function openNotice(raw: unknown): Promise<void> {
  const target = noticeTargetUrl(raw, self.location.origin);
  if (!target) return;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = windows.find((client) => client.url.startsWith(self.location.origin));
  if (existing) {
    try {
      const navigated = await existing.navigate(target);
      if (navigated) {
        await navigated.focus();
        return;
      }
    } catch {
      // Some clients cannot navigate (prerendered, discarded): open the screen in a new window.
    }
  }
  await self.clients.openWindow(target);
}
