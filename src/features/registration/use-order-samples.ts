"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";
import type { Sample } from "@/features/samples/types";

export interface OrderSamples {
  /** The order's specimens, or null while the read is in flight. */
  samples: Sample[] | null;
  /** True once the read has been refused. */
  failed: boolean;
}

/**
 * The specimens the laboratory holds for an order — `GET /orders/:id/samples`.
 *
 * Lifted out of the panel that renders them because two things on the review
 * need the same answer once an order exists: the completion summary, which
 * says how many tubes the patient is about to have drawn, and the specimen
 * section, which lists them. Two components calling this would be two
 * requests for one answer — and could disagree while the second was still in
 * flight.
 *
 * `enabled` is the caller's `sample:read`. Without that grant the request is
 * **not made** rather than made and hidden: the default Receptionist role
 * does not hold it, and the specimen section falls back to deriving the plan
 * from the test catalogue instead.
 *
 * The answer is keyed by the order it answers, so a workspace moved to
 * another order cannot show the previous one's tubes for a frame.
 */
export function useOrderSamples(orderId: string | null, enabled: boolean): OrderSamples {
  const [answer, setAnswer] = useState<{
    key: string;
    samples: Sample[] | null;
  } | null>(null);

  useEffect(() => {
    if (orderId === null || !enabled) return;

    const controller = new AbortController();

    apiData<Sample[]>(`/api/v1/orders/${orderId}/samples`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setAnswer({ key: orderId, samples: loaded });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswer({ key: orderId, samples: null });
      });

    return () => controller.abort();
  }, [orderId, enabled]);

  if (orderId === null || !enabled) return { samples: null, failed: false };

  const current = answer?.key === orderId ? answer : null;

  return {
    samples: current?.samples ?? null,
    failed: current !== null && current.samples === null,
  };
}
