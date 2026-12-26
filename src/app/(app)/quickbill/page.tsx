"use client";

import { useSearchParams } from "next/navigation";

import { QuickBillSheet } from "@/features/quick-bill/quick-bill-sheet";

/**
 * Billing a walk-in on one screen. `?patient=` opens it on somebody already
 * picked elsewhere, and a different patient is a new sheet, so nothing typed
 * for one is billed to the next.
 */
export default function QuickBillPage() {
  const patientId = useSearchParams().get("patient") ?? "";
  return <QuickBillSheet key={patientId} openWith={patientId} />;
}
