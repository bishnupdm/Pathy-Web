"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Ask before unsaved edits are lost.
 *
 * Four ways out are covered: an action on the screen itself (`guard`), a
 * link in the application, the browser's Back and Forward, and closing or
 * reloading the tab, where the browser asks in its own words.
 *
 * Back is stopped through the browser's Navigation API, because the App Router
 * offers nothing. A browser without it goes back unasked, and one that has it
 * lets a second Back through, so nobody can be held on a page.
 */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  /** What was asked for, held until somebody says whether to go ahead. */
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  /** Somebody said yes to going back, and the next one is them going. */
  const told = useRef(false);

  const guard = useCallback(
    (run: () => void) => {
      if (dirty) setPending({ run });
      else run();
    },
    [dirty],
  );

  useEffect(() => {
    if (!dirty) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    // On the way down, so it runs before the link's own handler.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target !== "" && link.target !== "_self") || link.hasAttribute("download")) return;

      const url = new URL(link.href, window.location.href);
      // Another site unloads the page, which the browser asks about itself.
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setPending({
        run: () => {
          router.push(`${url.pathname}${url.search}${url.hash}`);
        },
      });
    };

    const { navigation } = window as { navigation?: Navigation };
    const onNavigate = (event: NavigateEvent) => {
      // Cancellable only between this application's own pages.
      if (event.navigationType !== "traverse" || !event.cancelable) return;
      if (told.current) {
        told.current = false;
        return;
      }

      const { key } = event.destination;
      event.preventDefault();
      setPending({
        run: () => {
          told.current = true;
          navigation?.traverseTo(key);
        },
      });
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty, router]);

  return {
    asking: pending !== null,
    guard,
    confirm: () => {
      setPending(null);
      pending?.run();
    },
    cancel: () => {
      setPending(null);
    },
  };
}
