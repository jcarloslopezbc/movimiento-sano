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
        source: "/serwist/:path*",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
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
