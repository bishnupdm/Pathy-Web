"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { NeedsInternetNotice } from "@/components/shell/needs-internet";

const ASK_EVERY_MS = 5_000;

/**
 * Where `public/sw.js` sends an address it could not open.
 *
 * It leaves only once that address itself answers. Going back on the
 * application's word that all is well would be sent straight here again, for
 * ever: the application opens before it knows it is offline.
 */
export default function OfflinePage() {
  const router = useRouter();

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("to") ?? "/";
    const wanted = new URL(asked, window.location.origin);
    // Anybody can write a link to this page, so it only leads back in here.
    const target =
      wanted.origin === window.location.origin ? wanted.pathname + wanted.search : "/dashboard";

    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = new AbortController();
    async function ask() {
      try {
        // `HEAD` is not answered by the service worker, so this is the network.
        await fetch(target, { method: "HEAD", cache: "no-store", signal: stop.signal });
        router.replace(target);
      } catch {
        if (!stop.signal.aborted) timer = setTimeout(() => void ask(), ASK_EVERY_MS);
      }
    }
    void ask();

    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [router]);

  return <NeedsInternetNotice />;
}
