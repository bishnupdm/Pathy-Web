"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { OrderBuilder } from "@/features/orders/order-builder";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";

/**
 * Place an order against a visit — docs/DESIGN.md §30.
 *
 * A page of its own rather than a drawer: order creation is the
 * highest-frequency workflow in the system and needs room for a search
 * result list, the selection and a running total to be visible at once.
 * Reaching it is one click from the visit, which is the "do not force users
 * through unnecessary multi-page navigation" that §29 asks for.
 *
 * The visit is loaded here rather than passed through navigation state, so
 * the URL is shareable and a reload lands in the same place.
 */
export default function NewOrderPage({ params }: { params: Promise<{ visitId: string }> }) {
  const { visitId } = use(params);
  const { can } = useAuth();
  const router = useRouter();

  const [visit, setVisit] = useState<Visit | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canOrder = can("order:create");

  /**
   * Starts false when there is nothing to load.
   *
   * A caller without `order:create` never fires the request, so there is no
   * loading state to leave — and setting one from inside the effect just to
   * clear it would cascade a render for a screen that is already decided.
   */
  const [loading, setLoading] = useState(canOrder);

  useEffect(() => {
    if (!canOrder) return;
    const controller = new AbortController();

    apiData<Visit>(`/api/v1/visits/${visitId}`, { signal: controller.signal })
      .then(async (loaded) => {
        if (controller.signal.aborted) return;
        setVisit(loaded);
        // The visit carries its patient, but only the fields the visit list
        // needs. Ordering shows the patient's own header, so fetch the record.
        setPatient(
          loaded.patient ??
            (await apiData<Patient>(`/api/v1/patients/${loaded.patientId}`, {
              signal: controller.signal,
            })),
        );
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "That visit does not exist in this laboratory."
            : "Could not load this visit.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [visitId, canOrder]);

  if (!canOrder) {
    return (
      <Alert tone="info" title="No access to ordering">
        You do not have permission to place orders. An administrator can grant it.
      </Alert>
    );
  }

  if (loading) return <DetailSkeleton label="Loading the visit" />;

  if (error || !visit || !patient) {
    return (
      <div className="flex flex-col gap-lg">
        <Alert tone="error" title="Visit not available">
          {error ?? "Could not load this visit."}
        </Alert>
        <Link href="/visits" className="text-body text-primary hover:underline">
          Back to visits
        </Link>
      </div>
    );
  }

  if (visit.status !== "OPEN") {
    return (
      <div className="flex flex-col gap-lg">
        <Alert tone="warning" title="This visit cannot take new orders">
          It is {visit.status.toLowerCase()}. Orders are placed against an open visit — start a new
          one if the patient is attending again.
        </Alert>
        <Link
          href={`/patients/${visit.patientId}`}
          className="text-body text-primary hover:underline"
        >
          Back to the patient
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[
          { label: "Patients", href: "/patients" },
          { label: patientName(patient), href: `/patients/${visit.patientId}` },
          { label: `Visit ${visit.visitNumber}` },
          { label: "New order" },
        ]}
        title="New order"
        description="Search the catalogue, add what the patient needs, and check the total before placing it."
      />

      <OrderBuilder
        patient={patient}
        visit={visit}
        onPlaced={(order) => router.push(`/orders/${order.id}`)}
      />
    </div>
  );
}
