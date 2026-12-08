import type { MetadataRoute } from "next";

import { appConfig } from "@/config/app";

/**
 * Web app manifest — the PWA foundation for Phase 0.
 *
 * Installability only. The service worker, offline app shell and IndexedDB
 * local database are Phase 13 (docs/PHASES.md §19) and must not be added here.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: appConfig.name,
    short_name: appConfig.shortName,
    description: appConfig.description,
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    // Two of the three literals that cannot live in `globals.css`
    // (DESIGN.md §93). They must track --color-canvas and --color-primary;
    // the third is `viewport.themeColor` in `app/layout.tsx`.
    background_color: "#f5f6f2",
    theme_color: "#173f3a",
    categories: ["medical", "productivity", "business"],
    icons: [
      {
        src: "/favicon/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/favicon/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/favicon/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
