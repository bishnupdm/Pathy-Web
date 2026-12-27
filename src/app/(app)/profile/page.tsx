"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { SignOutDialog } from "@/components/shell/sign-out-dialog";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { AccessCard } from "@/features/profile/access-card";
import { AccountCard } from "@/features/profile/account-card";
import { SecurityCard } from "@/features/profile/security-card";

/**
 * Your own account — docs/UI_IMPLEMENTATION_PLAN.md §D.7, docs/DESIGN.md §61.
 *
 * ## It edits three things and states a fourth
 *
 * **Self-service profile editing is the thing §O.1 was deferred to**, and it
 * arrived on 2026-12-25: `/auth/me` now carries the caller's `name` and
 * `phone`, and `PATCH /auth/me` writes those two plus their sign-in address.
 * Nothing on this screen reaches for `PATCH /members/:membershipId`, which
 * is an administrator's route over somebody else and is refused outright for
 * anybody holding a membership in a second laboratory.
 *
 * The **role is stated, never edited** — access is granted, not claimed —
 * and so are the branches, which have no self-service route at all. `AccessCard` holds them and says who changes them, instead of the
 * screen offering a control that would 403.
 *
 * ## Not in the navigation rail
 *
 * Every rail entry declares a permission (`nav-items.ts`). This screen needs
 * none, because the resource is the caller's own session, so it belongs to
 * the user menu that already carries Sign out rather than to a
 * permission-gated group.
 *
 * ## It is titled "My account"
 *
 * The menu entry it hangs off was renamed from `Profile` when **Lab
 * account** (`/settings/account`) was added beside it, and a screen whose
 * heading disagrees with the entry that opened it reads as the wrong
 * screen. **The route is unchanged** — a label need not be its path
 * (`nav-items.ts`), and `/profile` is what every bookmark points at.
 */
export default function ProfilePage() {
  const { user } = useAuth();
  const [leaving, setLeaving] = useState(false);

  // The shell redirects an unauthenticated caller and renders its own screen
  // when no laboratory is selected, so neither is reachable here. Narrowed
  // rather than asserted: an unreachable branch is cheaper than a `!`.
  if (!user) return null;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="My account"
        description="Your own details, and what you can use in this laboratory."
        action={
          <Button
            variant="secondary"
            icon={<LogOut aria-hidden="true" className="size-4" />}
            onClick={() => setLeaving(true)}
          >
            Sign out
          </Button>
        }
      />

      <div className="grid items-stretch gap-xl desktop:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AccountCard />
        <AccessCard tenant={user.activeTenant} />
      </div>

      <SecurityCard />

      <SignOutDialog open={leaving} onClose={() => setLeaving(false)} />
    </div>
  );
}
