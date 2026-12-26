"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Where `public/sw.js` sends an address it could not open.
 *
 * The shell shows "needs the internet" in place of this page until the server
 * answers, so by the time it renders there is only one thing left to do.
 */
export default function OfflinePage() {
  const router = useRouter();

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("to") ?? "/";
    const target = new URL(asked, window.location.origin);
    // Anybody can write a link to this page, so it only leads back in here.
    router.replace(
      target.origin === window.location.origin ? target.pathname + target.search : "/",
    );
  }, [router]);

  return null;
}
