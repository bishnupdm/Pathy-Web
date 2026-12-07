"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";

export interface LoadedRecord<T> {
  /** The record for the id currently asked for, or null. */
  record: T | null;
  /** True once this id has been asked for and refused. */
  failed: boolean;
  /** What to say about the refusal. Null while there is nothing to say. */
  message: string | null;
}

/**
 * One record, read from the id in the URL — Phase UI-13 acceptance 3.
 *
 * The registration workspace keeps its state in the query string and
 * re-reads each record from the API, so a reload resumes and a resumed
 * workspace is honest about anything that changed meanwhile.
 *
 * ## The answer is keyed by the id it answers
 *
 * This is the part that matters, and it is a safety property rather than a
 * tidiness one: while a **new** id is in flight, this returns `null`, never
 * the record it last held. A patient's name left on screen beside another
 * patient's id is the one failure this product must not produce
 * (docs/DESIGN.md §27, §65) — and it is also what clearing state inside an
 * effect would have risked for a frame.
 *
 * Keying also removes every synchronous `setState` from the effect: an id
 * going away needs no write at all, because the key no longer matches.
 */
export function useRecord<T>(resource: string, id: string, token = 0): LoadedRecord<T> {
  const key = `${id}:${String(token)}`;

  const [answer, setAnswer] = useState<{
    key: string;
    record: T | null;
    message: string | null;
  } | null>(null);

  useEffect(() => {
    if (id === "") return;

    const controller = new AbortController();
    const asked = `${id}:${String(token)}`;

    apiData<T>(`/api/v1/${resource}/${id}`, { signal: controller.signal })
      .then((record) => {
        if (!controller.signal.aborted) setAnswer({ key: asked, record, message: null });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setAnswer({
          key: asked,
          record: null,
          message:
            caught instanceof ApiError && caught.status === 404
              ? "That record does not exist in this laboratory."
              : "That record could not be read.",
        });
      });

    return () => controller.abort();
  }, [resource, id, token]);

  if (id === "") return { record: null, failed: false, message: null };

  const current = answer?.key === key ? answer : null;

  return {
    record: current?.record ?? null,
    failed: current !== null && current.record === null,
    message: current?.message ?? null,
  };
}
