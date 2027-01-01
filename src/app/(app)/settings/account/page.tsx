"use client";

import Link from "next/link";
import { Stamp } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { LabIdentityCard } from "@/features/administration/lab-identity-card";
import { useLabAccount } from "@/features/administration/use-lab-account";

/**
 * The laboratory's own account — the other half of `/profile`.
 *
 * The user menu used to carry one entry, `Profile`, which answered "who am
 * I" and left "what is this laboratory" unanswered anywhere: its name and
 * its registration number lived only inside the form for changing them.
 * Asked for directly as the second half of that menu — **My account** and
 * **Lab account**.
 *
 * ## It edits everything except the Lab ID
 *
 * Asked for directly, 2026-12-25. `LabIdentityCard` carries the form and
 * sends one `PUT /branding` — the same endpoint the document-templates
 * workspace writes, so there is no second definition of what branding is.
 * The **Lab ID is not a field in it**: it is minted rather than chosen
 * (`labman-server/src/tenant/lab-id-format.ts`), no endpoint renames a
 * laboratory, and their existing log lines carry the id they were made with.
 *
 * ## One card
 *
 * It had a branded header, a branches list and a head count as well. All
 * three were **removed by explicit instruction**, 2026-12-25, and
 * `use-lab-account.ts` was narrowed to the one read that is left rather
 * than kept fetching three. The branches and the people are each a screen of
 * their own in Administration; this no longer summarises them, and the Lab
 * ID moved into the card with a copy icon beside it.
 *
 * ## There is no tenant endpoint
 *
 * `users` has no tenant-scoped listing and neither does `tenants`
 * (docs/MULTI_TENANCY.md §13): the laboratory is identified by `tenantCode`
 * on the session and named by `lab_branding` underneath it. So the identity
 * on this card is branding — exactly what leaves the building on a report —
 * with the Lab ID first.
 *
 * ## The whole card is absent without `tenant:read`
 *
 * `DashboardService`'s rule and `features/case-context`'s: a fact the caller
 * cannot see is omitted rather than blanked, and the read behind it is never
 * issued (`use-lab-account.ts`).
 */
export default function LabAccountPage() {
  const { user, can } = useAuth();
  const account = useLabAccount(can);

  // The shell redirects an unauthenticated caller, so this is narrowed
  // rather than asserted — the same unreachable branch `/profile` keeps.
  if (!user) return null;
  const tenant = user.activeTenant;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Lab account"
        description="Who your laboratory is. Reports and bills are printed with these details."
        action={
          can("tenant:manage") && can("tenant:read") ? (
            <Link
              href="/settings/document-templates/report"
              className="inline-flex h-(--control-height-desktop) items-center gap-sm rounded-md border border-border-strong bg-surface px-lg text-button text-ink transition-colors duration-fast hover:bg-surface-subtle"
            >
              <Stamp aria-hidden="true" className="size-4" />
              Logo and colours
            </Link>
          ) : null
        }
      />

      {!can("tenant:read") ? (
        <Alert tone="info" title="No access to these details">
          You do not have permission to see this. An administrator can grant it.
        </Alert>
      ) : account.error !== null ? (
        <Alert
          tone="error"
          title="Could not load your laboratory's details"
          action={
            <Button type="button" size="sm" onClick={account.reload}>
              Try again
            </Button>
          }
        >
          {account.error}
        </Alert>
      ) : account.branding === null ? (
        <LoadingCard />
      ) : (
        /* Branding, not branch identity. A branch's own legal name, address
           and accreditation number override these wherever they are set
           (`BrandingService`), which is why the card says so. */
        <LabIdentityCard
          labId={tenant?.tenantCode ?? null}
          branding={account.branding}
          canManage={can("tenant:manage")}
          onSaved={account.apply}
        />
      )}
    </div>
  );
}

/** The card's shape while its one read is in flight. */
function LoadingCard() {
  return (
    <SkeletonRegion label="Loading your laboratory's details">
      <Surface className="overflow-hidden">
        <div className="flex min-h-[57px] items-center border-b border-border bg-card-header px-xl py-md">
          <Skeleton className="h-6 w-48" />
        </div>
        <div className="flex flex-col gap-xl px-xl py-lg">
          <Skeleton className="h-16 w-full" />
          <div className="grid gap-xl tablet:grid-cols-2 desktop:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        </div>
      </Surface>
    </SkeletonRegion>
  );
}
