"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import type { BillDocument } from "./bill-document";
import { BillPreview } from "./bill-preview";
import { useBillPageSize } from "./print-preference";

/**
 * Print a bill from a list, without opening it.
 *
 * It prints the same `BillPreview` the bill's own page does, through the
 * browser, so the copy is the same document and needs nothing installed on
 * the server. The caller renders `copy` outside its `no-print` content.
 */
export function usePrintBill(): {
  print: (invoiceId: string) => void;
  /** The bill being fetched, so its button can say so. */
  busyId: string | null;
  copy: ReactNode;
} {
  const toast = useToast();
  const [pageSize] = useBillPageSize();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [document, setDocument] = useState<BillDocument | null>(null);
  const copyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (document === null) return;
    let live = true;

    // The letterhead has to be decoded before the dialog freezes the page,
    // or the first print comes out without it.
    const images = Array.from(copyRef.current?.querySelectorAll("img") ?? []);
    void Promise.allSettled(images.map((image) => image.decode())).then(() => {
      if (!live) return;
      window.print();
      setDocument(null);
    });

    return () => {
      live = false;
    };
  }, [document]);

  function print(invoiceId: string): void {
    if (busyId !== null) return;
    setBusyId(invoiceId);

    apiData<BillDocument>(`/api/v1/invoices/${invoiceId}/bill`)
      .then(setDocument)
      .catch((caught: unknown) => {
        toast.error(
          "Could not print this bill",
          caught instanceof ApiError ? caught.message : "Try again.",
        );
      })
      .finally(() => setBusyId(null));
  }

  return {
    print,
    busyId,
    copy:
      document === null ? null : (
        <div ref={copyRef} className="bill-print-only" data-page-size={pageSize}>
          <BillPreview document={document} chrome={document.chrome} pageSize={pageSize} />
        </div>
      ),
  };
}
