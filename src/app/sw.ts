/// <reference lib="esnext" />
/// <reference lib="webworker" />
// Service worker source, bundled into public/sw.js by scripts/build-sw.ts after `next build`.
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

import { offlineFallbackFor } from "../shared/infrastructure/offline-fallback";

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
