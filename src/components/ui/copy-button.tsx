"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";

/**
 * One gesture to copy one value, and an announcement that it worked.
 *
 * Extracted verbatim from `CredentialNotice`, which was the only place in
 * the application that copied anything, when the Lab account screen needed
 * the same gesture for a support identifier
 * (`AGENTS.md`: build the shared component, not the second copy). Its
 * behaviour is unchanged — including the swallowed failure, which matters:
 *
 * **A refused clipboard must not read as a failed action.** Access can be
 * denied over plain HTTP or by policy, and the value is on screen either
 * way, so the button simply does not say "Copied".
 *
 * `aria-live` carries the confirmation, because swapping a button's own
 * label is not reliably announced once focus is already on it.
 *
 * ## `icon` is a mode, not a second component
 *
 * A value sitting inside a row of facts cannot carry a labelled button
 * beside it without becoming the loudest thing on the panel, so `icon`
 * renders the same gesture as an `IconButton` — glyph only, the label
 * becoming its accessible name and tooltip (§45: an icon with no accessible
 * name is unclear by construction). Everything else is identical, which is
 * the point: there is one implementation of copying in this application.
 */
export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  announcement = "Copied to the clipboard.",
  size,
  variant,
  icon = false,
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  /** What a screen reader hears. Name the thing — "Lab ID copied". */
  announcement?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary" | "ghost";
  /** Glyph only, for a value inside a row of facts. */
  icon?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (icon) {
    return (
      <>
        <IconButton
          size="sm"
          label={copied ? copiedLabel : label}
          icon={
            copied ? (
              <Check aria-hidden="true" className="size-3.5" />
            ) : (
              <Copy aria-hidden="true" className="size-3.5" />
            )
          }
          onClick={() => void copy()}
        />
        <p aria-live="polite" className="sr-only-label">
          {copied ? announcement : ""}
        </p>
      </>
    );
  }

  return (
    <>
      <Button type="button" size={size} variant={variant} onClick={() => void copy()}>
        {copied ? (
          <>
            <Check aria-hidden="true" className="size-4" />
            {copiedLabel}
          </>
        ) : (
          <>
            <Copy aria-hidden="true" className="size-4" />
            {label}
          </>
        )}
      </Button>
      <p aria-live="polite" className="sr-only-label">
        {copied ? announcement : ""}
      </p>
    </>
  );
}
