"use client";

import { LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { Surface, SurfacePanel } from "@/components/ui/surface";

/**
 * Your own account — docs/UI_IMPLEMENTATION_PLAN.md §D.7, docs/DESIGN.md §61.
 *
 * ## It reads, and does not write
 *
 * Everything on this page comes from `GET /auth/me`, which the session
 * already holds: there is no request here at all. That is not a shortcut —
 * it is the whole shape of the screen, for two reasons.
 *
 * `/auth/me` returns `userId`, `email` and the active tenant's `tenantCode`,
 * `membershipId`, `authorizedBranchIds`, `branches`, `roles` and
 * `permissions`. **No display name, no phone, no laboratory name** — that
 * trio is a recorded open product decision (§O.1), deferred to when
 * self-service profile editing is built, and nothing on this page may be
 * written to depend on one existing. Role name is not in that gap: it is
 * resolved by the server (`RolesService.namesForMembership`, no permission
 * code — the resource is the caller's own membership) specifically so it
 * sits where those later additions will.
 *
 * And there is no self-service write to answer with: `PATCH
 * /members/:membershipId` requires `user:manage`, is refused outright for
 * anybody holding an active membership in a second laboratory, and there is
 * no password-change route at all (docs/API.md §11.1). So the page says who
 * to ask rather than offering a form that would 403 — see the closing alert.
 *
 * ## Not in the navigation rail
 *
 * Every rail entry declares a permission (`nav-items.ts`). This screen needs
 * none, because the resource is the caller's own session, so it belongs to
 * the user menu that already carries Sign out rather than to a
 * permission-gated group.
 */
export default function ProfilePage() {
  const { user, signOut } = useAuth();

  // The shell redirects an unauthenticated caller and renders its own screen
  // when no laboratory is selected, so neither is reachable here. Narrowed
  // rather than asserted: an unreachable branch is cheaper than a `!`.
  if (!user) return null;
  const tenant = user.activeTenant;
  // A membership can hold more than one role (docs/API.md §9) — joined
  // rather than listed, since this is one fact among several rather than
  // its own panel. `undefined` rather than `""` so `Fact` renders its em
  // dash instead of a blank cell for a membership that holds none.
  const roleNames = tenant?.roles.length
    ? tenant.roles.map((role) => role.name).join(", ")
    : undefined;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Profile"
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
          {/* The address is the identity, so it is the heading. There is no
              name to put above it (§O.1). */}
          <p className="truncate text-section-title text-ink">{user.email}</p>
          <p className="mt-xs text-small text-ink-muted">
            {tenant ? (
              <>
                Signed in to <span className="font-mono">{tenant.tenantCode}</span>
              </>
            ) : (
              "No laboratory selected for this session."
            )}
          </p>
        </div>
      </Surface>

      <SurfacePanel title="Account" bodyClassName="px-xl py-lg">
        <DescriptionList columns={3}>
          <Fact label="Email">{user.email}</Fact>
          {/* A code, not a name: the session payload carries no laboratory
              name (§O.1), and the sidebar shows the same code. */}
          <Fact label="Laboratory" mono>
            {tenant?.tenantCode}
          </Fact>
          {/* Named access, not authority: what this role lets the caller do
              is still `permissions`, further down the alert at the bottom
              points to. Two tests with identical codes but different names
              across two laboratories is why nothing else in the application
              branches on this string (§O.2). */}
          <Fact label="Role">{roleNames}</Fact>
        </DescriptionList>
      </SurfacePanel>

      {/* Not a disabled form. There is no endpoint behind one: a tenant
          administrator's `PATCH` is refused for anybody who also works for
          another laboratory, and no self-service password route exists
          (docs/API.md §11.1). Saying so is more use than a button that
          would 403. */}
      <Alert tone="info" title="Changing any of this">
        Your email address is your sign-in identity and is never editable. Ask an administrator of
        this laboratory to correct your details, change your branches or roles, or reset your
        password.
      </Alert>
    </div>
  );
}
