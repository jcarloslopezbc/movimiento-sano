// Builds the service worker into public/sw.js after `next build`.
//
// Serwist's Turbopack route handler prerenders /serwist/sw.js during `next build`, but in
// this project the prerender was intermittent (with several route handlers, some builds
// left the route dynamic, and the standalone server then tried to bundle src/app/sw.ts at
// runtime and failed). Running the same Serwist API here makes the output deterministic.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { createSerwistRoute } from "@serwist/turbopack";

// Versions the precached offline page by its source, so clients re-download it only when it changes.
const offlineRevision = createHash("sha256")
  .update(readFileSync("src/app/~offline/page.tsx"))
  .digest("hex")
  .slice(0, 16);

const { GET } = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
  additionalPrecacheEntries: [{ url: "/~offline", revision: offlineRevision }],
  // Do not precache the worker itself or its source map.
  globIgnores: ["public/sw.js", "public/sw.js.map"],
});

for (const file of ["sw.js", "sw.js.map"]) {
  const response = await GET(new Request(`http://localhost/serwist/${file}`), {
    params: Promise.resolve({ path: file }),
  });
  const body = await response.text();
  if (!response.ok || body.length === 0) {
    throw new Error(`Could not build ${file}: HTTP ${response.status}`);
  }
  writeFileSync(`public/${file}`, body);
}
console.log("Service worker written to public/sw.js");
