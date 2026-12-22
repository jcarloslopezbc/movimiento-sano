// The staff panel is its own installable app (decision 2026-12-22): a distinct id and start_url
// (/admin) so adding it to the home screen opens the panel, not the student /app. Same brand
// colors and icons as the student manifest in src/app/manifest.ts.
const ADMIN_MANIFEST = {
  id: "/admin",
  name: "Movimiento Sano · Panel",
  short_name: "Panel",
  description: "Panel de administración de Movimiento Sano.",
  lang: "es-MX",
  start_url: "/admin",
  // The whole origin, not /admin: an expired session redirects to /login?next=/admin and that
  // must stay inside the installed panel's standalone window (review finding R3-001).
  scope: "/",
  display: "standalone",
  background_color: "#fff8f5",
  theme_color: "#fff8f5",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    {
      src: "/icons/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};

export function GET() {
  return new Response(JSON.stringify(ADMIN_MANIFEST), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
