"use client";

import { LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Surface } from "@/components/ui/surface";
import { AccountCard } from "@/features/profile/account-card";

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
 * and so are the branches and the password, which have no self-service route
 * at all. The closing alert says which is which, instead of the screen
 * offering a control that would 403.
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
  const { user, signOut } = useAuth();

  // The shell redirects an unauthenticated caller and renders its own screen
  // when no laboratory is selected, so neither is reachable here. Narrowed
  // rather than asserted: an unreachable branch is cheaper than a `!`.
  if (!user) return null;
  const tenant = user.activeTenant;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="My account"
        description="Your account in this laboratory."
        action={
          <Button
            variant="secondary"
            icon={<LogOut aria-hidden="true" className="size-4" />}
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        }
      />

      <Surface padding="lg" className="flex items-center gap-lg">
        <Avatar email={user.email} size="lg" />
        <div className="min-w-0">
          {/* The name is the heading now that there is one. The address sits
              under it, because that is the credential rather than the
              person. */}
          <p className="truncate text-section-title text-ink">{user.name}</p>
          {/* The address, then the laboratory — and the missing-laboratory
              sentence on its own line rather than behind a separator with
              nothing before it, which is the shape `tenantIdentity` exists
              to prevent. */}
          <p className="mt-xs text-small text-ink-muted">
            {user.email}
            {tenant ? (
              <>
                {" · "}
                <span className="font-mono">{tenant.tenantCode}</span>
              </>
            ) : null}
          </p>
          {tenant === null ? (
            <p className="mt-xs text-small text-ink-muted">
              No laboratory selected for this session.
            </p>
          ) : null}
        </div>
      </Surface>

      {/* Name, email and telephone number are editable here; the role is a
          fact. `AccountCard` carries both modes and the reasoning for the
          exception. */}
      <AccountCard />

      {/* What this screen still cannot do, now that it can do the rest. The
          two are genuinely different: branches and roles are an
          administrator's to grant, and there is no password route anywhere
          in the API (docs/API.md §11.1). */}
      <Alert tone="info" title="What an administrator still does">
        Your role, your branches and your password are not changed here. Ask an administrator of
        this laboratory to change what you may do or where you may work, or to reset your password.
      </Alert>
    </div>
  );
}
