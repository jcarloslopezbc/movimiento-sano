import type { MetadataRoute } from "next";

// Colors match the cream background of the Movimiento Sano brand (lauravizcaya.com).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Movimiento Sano",
    short_name: "Movimiento Sano",
    description:
      "Guía Anual de Entrenamiento: fuerza, movimiento consciente y prevención de lesiones.",
    lang: "es-MX",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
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
}
