"use client";

import { useEffect } from "react";

import { NAV_GROUPS } from "./nav-items";

/** `/offline` stands in for one record's page, which cannot be kept ahead of time. */
const PAGES = [
  "/login",
  "/offline",
  "/profile",
  "/quickbill",
  "/settings/account",
  "/support",
  ...NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href)),
];

/**
 * Asks `public/sw.js` to keep the application's pages on this computer.
 *
 * Production only. In development the files are not named by their content, so
 * a kept one would go on being shown after it was edited; and one left behind by
 * a production build on the same address is taken away.
 */
export function KeepPages() {
  useEffect(() => {
    // Missing on a page served without HTTPS.
    const workers = (navigator as { serviceWorker?: ServiceWorkerContainer }).serviceWorker;
    if (!workers) return;

    if (process.env.NODE_ENV !== "production") {
      void workers
        .getRegistrations()
        .then((all) => Promise.all(all.map((one) => one.unregister())))
        .catch(() => undefined);
      return;
    }

    void workers
      .register("/sw.js", { updateViaCache: "none" })
      .then(() => workers.ready)
      .then((ready) => ready.active?.postMessage({ type: "keep", pages: [...new Set(PAGES)] }))
      // No connection, or a browser that refuses. The application works without.
      .catch(() => undefined);
  }, []);

  return null;
}
