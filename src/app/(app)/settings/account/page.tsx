"use client";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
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
  const branding = account.branding;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader title="Lab account" />

      {account.error === null ? null : (
        <Alert tone="error" title="Could not be loaded">
          {account.error}
        </Alert>
      )}

      {/* Branding, not branch identity. A branch's own legal name, address
          and accreditation number override these wherever they are set
          (`BrandingService`), which is why the card says so rather than
          presenting them as the only answer.

          The card owns its own editing — `Edit` in place, one `PUT
          /branding` on Save, and the Lab ID a fact in both modes because it
          is minted rather than chosen. */}
      {can("tenant:read") ? (
        <LabIdentityCard
          labId={tenant?.tenantCode ?? null}
          branding={branding}
          canManage={can("tenant:manage")}
          loading={account.loading}
          onSaved={account.apply}
        />
      ) : null}

      {/* Not a disabled form: a caller without `tenant:manage` is told who
          can change this rather than shown an `Edit` that would 403. The
          card hides the control; this says why it is not there. */}
      {can("tenant:manage") ? null : (
        <Alert tone="info" title="Changing any of this">
          This laboratory&rsquo;s name, branding, branches and members are changed by an
          administrator. Ask one to correct anything that is wrong here.
        </Alert>
      )}
    </div>
  );
}
