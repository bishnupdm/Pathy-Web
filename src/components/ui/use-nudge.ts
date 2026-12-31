import { useEffect, useRef, useState } from "react";

/** How long the keys have to rest before the last value counts as typed. */
const REST_MS = 700;
/** Between one shake and the next, for somebody still looking for what to do. */
const AGAIN_MS = 4000;

/**
 * A small shake of the button that comes next once it is `ready`, and again every few
 * seconds until it is pressed: `className={shaking ? "nudge" : ""}`.
 *
 * Not on the first digit of the last value, and not between two sentences: it
 * waits for the keys to rest, and for a long text to be left. Nor while the
 * person has found the button, or has a question open to answer first.
 */
export function useNudge<E extends HTMLElement>(
  ready: boolean,
  {
    onOpen = false,
  }: {
    /** Shake soon after a screen that opens ready, and not only after the longer wait. */
    onOpen?: boolean;
  } = {},
) {
  const [shaking, setShaking] = useState(false);
  const buttonRef = useRef<E>(null);
  /** It has shaken, or the screen opened ready: nobody has just finished it. */
  const reminding = useRef(ready && !onOpen);

  // After every render, on purpose: each key pressed is one, and so is the end
  // of a shake, and both start the wait again.
  useEffect(() => {
    if (!ready) {
      reminding.current = false;
      return;
    }

    const timer = setInterval(
      () => {
        if (document.activeElement instanceof HTMLTextAreaElement) return;
        if (document.querySelector('[aria-modal="true"]')) return;
        if (buttonRef.current?.matches(":hover, :focus")) return;
        reminding.current = true;
        setShaking(true);
      },
      reminding.current ? AGAIN_MS : REST_MS,
    );
    return () => clearInterval(timer);
  });

  return { buttonRef, shaking, onEnd: () => setShaking(false) };
}
