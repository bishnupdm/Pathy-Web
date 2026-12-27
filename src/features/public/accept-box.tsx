"use client";

import { Fragment, useId } from "react";

import { legalHref, legalName } from "./legal";
import type { LegalDocument } from "./legal";

/**
 * "I have read and accept" these versions, each a link to its words.
 *
 * What is sent is the documents that were on the screen, so one published a
 * moment later is refused rather than accepted unseen.
 */
export function AcceptBox({
  documents,
  checked,
  error,
  onChange,
}: {
  documents: readonly LegalDocument[];
  checked: boolean;
  error?: string;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-xs">
      <div className="flex items-start gap-md">
        <input
          id={id}
          type="checkbox"
          required
          checked={checked}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <label htmlFor={id} className="text-body font-normal text-ink">
          I have read and accept{" "}
          {documents.map(({ id: document, kind, version }, index) => (
            <Fragment key={document}>
              {index === 0 ? "" : index === documents.length - 1 ? " and " : ", "}
              the{" "}
              <a
                href={legalHref(kind, version)}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline underline-offset-2"
              >
                {legalName(kind).toLowerCase()}
              </a>
            </Fragment>
          ))}
          .
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-caption text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
