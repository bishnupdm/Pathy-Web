"use client";

import { LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { Surface, SurfacePanel } from "@/components/ui/surface";
import { summarisePermissions } from "@/features/profile/permission-summary";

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
 * `membershipId`, `authorizedBranchIds`, `branches` and `permissions`. **No
 * display name, no phone, no role name, no laboratory name.** Whether
 * `users` should gain a display name and `/auth/me` expose the tenant's and
 * the role's is a recorded open product decision (§O.1), not an oversight
 * here, and nothing on this page may be written to depend on one existing.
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
  // The branch the header is filtering by — a UI preference, and marked
  // below only to connect "where I am working" to "where I may work". It is
  // a convenience and never a control: the server confines every request to
  // the membership's grant regardless (docs/MULTI_TENANCY.md §11).
  const { selected, canChoose } = useBranch();

  // The shell redirects an unauthenticated caller and renders its own screen
  // when no laboratory is selected, so neither is reachable here. Narrowed
  // rather than asserted: an unreachable branch is cheaper than a `!`.
  if (!user) return null;
  const tenant = user.activeTenant;

  const groups = summarisePermissions(tenant?.permissions ?? []);
  const branches = tenant?.branches ?? [];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Profile"
        description="Your account, where you may work, and what this session is permitted to do."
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
                {" · "}
                {branches.length === 1 ? "1 branch" : `${String(branches.length)} branches`}
                {" · "}
                {tenant.permissions.length === 1
                  ? "1 permission"
                  : `${String(tenant.permissions.length)} permissions`}
              </>
            ) : (
              "No laboratory selected for this session."
            )}
          </p>
        </div>
      </Surface>

      <div className="grid gap-lg desktop:grid-cols-2">
        <SurfacePanel title="Account" bodyClassName="px-xl py-lg">
          <DescriptionList columns={2}>
            <Fact label="Email">{user.email}</Fact>
            {/* Quoted at an administrator or at support, which is the only
                reason either identifier is on screen. */}
            <Fact label="User id" mono>
              {user.userId}
            </Fact>
          </DescriptionList>
        </SurfacePanel>

        <SurfacePanel title="This laboratory" bodyClassName="px-xl py-lg">
          <DescriptionList columns={2}>
            {/* A code, not a name: the session payload carries no laboratory
                name (§O.1), and the sidebar shows the same code. */}
            <Fact label="Laboratory" mono>
              {tenant?.tenantCode}
            </Fact>
            {/* The membership, because that — not the user — is the record an
                administrator addresses (docs/API.md §11.1). */}
            <Fact label="Membership id" mono>
              {tenant?.membershipId}
            </Fact>
          </DescriptionList>
        </SurfacePanel>
      </div>

      <SurfacePanel title="Branch access" bodyClassName="px-xl py-lg">
        {branches.length === 0 ? (
          <EmptyState
            title="This membership has no branch access."
            description="An administrator can grant it."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {branches.map((branch) => (
              <li
                key={branch.id}
                className="flex items-center justify-between gap-md py-sm first:pt-0 last:pb-0"
              >
                <span className="min-w-0">
                  <span className="block truncate text-body text-ink">{branch.name}</span>
                  <span className="block font-mono text-caption text-ink-muted">{branch.code}</span>
                </span>
                {selected?.id === branch.id ? (
                  <span className="shrink-0 rounded-pill bg-primary-soft px-sm py-xs text-caption font-medium text-primary">
                    Working here
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-lg text-caption text-ink-muted">
          {canChoose
            ? "The header chooses which of these you are working in. "
            : "You work in one branch, so the header offers no choice. "}
          Every request is confined to this list by the server, whatever this browser asks for.
        </p>
      </SurfacePanel>

      <SurfacePanel
        title="Permissions"
        // Roles, not a role name: the session payload carries the resolved
        // permission list and no role names at all (§O.1), so the screen can
        // say where these came from but never which role gave which.
        action={<span className="text-caption text-ink-muted">From the roles you hold</span>}
        bodyClassName="px-xl py-lg"
      >
        {groups.length === 0 ? (
          <EmptyState
            title="This membership holds no permissions yet."
            description="Permissions come from roles. An administrator can assign one."
          />
        ) : (
          <div className="grid gap-xl tablet:grid-cols-2 desktop:grid-cols-3">
            {groups.map((group) => (
              <section key={group.label}>
                <h4 className="text-caption font-semibold text-ink-muted">{group.label}</h4>
                <dl className="mt-sm flex flex-col gap-md">
                  {group.resources.map((grant) => (
                    <div key={grant.resource} className="flex flex-col gap-xs">
                      <dt className="text-small text-ink">{grant.label}</dt>
                      <dd className="flex flex-wrap gap-xs">
                        {grant.actions.map((action) => (
                          <span
                            key={action}
                            className="rounded-pill bg-surface-subtle px-sm py-xs text-caption text-ink-secondary"
                          >
                            {action}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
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
