import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-hosted on Coolify: emit a minimal server for the Docker image.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Next.js PWA guide: never cache the service worker script, so updates reach users.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          // Only script-src: a default-src would also block the worker's fetches to Supabase.
          { key: "Content-Security-Policy", value: "script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
