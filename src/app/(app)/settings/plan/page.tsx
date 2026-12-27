import type { Metadata } from "next";

import { LinkButton } from "@/components/ui/link-button";
import { OwnerPage } from "@/features/owner/owner-page";
import { PlanAndPayments } from "@/features/owner/plan-and-payments";

export const metadata: Metadata = { title: "Plan and payments" };

export default function PlanPage() {
  return (
    <OwnerPage
      title="Plan and payments"
      description="What you pay for, and your invoices."
      action={
        <div className="flex flex-wrap gap-md">
          <LinkButton href="/settings/agreements">Agreements</LinkButton>
          {/* Only while developing, by the owner's instruction. Settings still offers it. */}
          {process.env.NODE_ENV === "development" ? (
            <LinkButton href="/settings/your-data">Your data</LinkButton>
          ) : null}
        </div>
      }
    >
      <PlanAndPayments />
    </OwnerPage>
  );
}
