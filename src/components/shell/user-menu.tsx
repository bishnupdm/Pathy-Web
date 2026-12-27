"use client";

import { useState } from "react";
import { Building2, CreditCard, LogOut, UserRound } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuChevron, MenuItem, MenuLink, MenuSeparator } from "@/components/ui/menu";
import { SignOutDialog } from "./sign-out-dialog";

/**
 * Who is signed in, and the way out — docs/DESIGN.md §15, §61.
 *
 * The trigger is a name, as a person thinks of themselves; the address they
 * sign in with is inside. An account with no name recorded shows the address.
 *
 * ## The account section is this menu's, not the rail's
 *
 * `/profile` declares no permission, because its resource is the caller's
 * own session — so it has no place among the rail's permission-gated
 * entries (`nav-items.ts`) and belongs here, beside Sign out.
 *
 * ## Two accounts, because there are two
 *
 * `Profile` was one entry answering "who am I", and nothing answered "what
 * is this laboratory" — its registered name, registration number, locations
 * and head count were spread across three administration screens, each of
 * which is a form for changing one of them. Asked for directly: **My
 * account** (`/profile`, the caller's own session) and **Lab account**
 * (`/settings/account`, the laboratory the session is signed in to).
 *
 * The paths are unchanged and un-renamed. `/profile` keeps its route
 * because every bookmark and the shell's own tests point at it, and a label
 * need not be its path — the rule `nav-items.ts` already states for
 * `Collection` at `/samples` and `Reports` at `/report-register`.
 *
 * **Lab account is gated on `tenant:read`** and absent without it, never
 * disabled: the screen behind it issues no read a caller lacking that code
 * could satisfy, so offering it would open on a refusal — the same leak
 * `features/operations/tabs.ts` closed twice. My account is ungated for the
 * same reason `/profile` declares no permission.
 *
 * **Plan and payments is the account owner's alone**, by the column that says
 * so rather than by a permission somebody could be given.
 */
export function UserMenu() {
  const { user, can } = useAuth();
  const [leaving, setLeaving] = useState(false);
  if (!user) return null;

  const tenant = user.activeTenant;
  const name = user.name || user.email;
  const role = tenant?.roles[0]?.name;

  return (
    <>
      <Menu
        label={`Account: ${name}`}
        trigger={
          <>
            <Avatar name={user.name} email={user.email} />
            <span className="hidden max-w-[180px] flex-col items-start leading-tight tablet:flex">
              <span className="max-w-full truncate font-medium text-ink">{name}</span>
              {role ? (
                <span className="max-w-full truncate text-caption text-ink-muted">{role}</span>
              ) : null}
            </span>
            <MenuChevron />
          </>
        }
      >
        <div className="w-72 max-w-full">
          <div className="flex items-center gap-md px-lg pt-md pb-lg">
            <Avatar name={user.name} email={user.email} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-body font-semibold text-ink">{name}</p>
              {user.name ? (
                <p className="truncate text-small text-ink-secondary">{user.email}</p>
              ) : null}
              {role ? <p className="truncate text-caption text-ink-muted">{role}</p> : null}
            </div>
          </div>

          {tenant ? (
            <dl className="mx-lg mb-md grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs rounded-md bg-surface-subtle px-md py-sm text-caption">
              <dt className="text-ink-muted">Lab ID</dt>
              <dd className="truncate text-right font-mono text-ink">{tenant.tenantCode}</dd>
              <dt className="text-ink-muted">
                {tenant.branches.length === 1 ? "Branch" : "Branches"}
              </dt>
              <dd className="truncate text-right text-ink">{branchSummary(tenant.branches)}</dd>
            </dl>
          ) : null}

          <MenuSeparator />

          <MenuLink href="/profile">
            <UserRound aria-hidden="true" className={ICON} />
            My account
          </MenuLink>

          {can("tenant:read") ? (
            <MenuLink href="/settings/account">
              <Building2 aria-hidden="true" className={ICON} />
              Lab account
            </MenuLink>
          ) : null}

          {tenant?.isOwner ? (
            <MenuLink href="/settings/plan">
              <CreditCard aria-hidden="true" className={ICON} />
              Plan and payments
            </MenuLink>
          ) : null}

          <MenuSeparator />

          <MenuItem tone="danger" onSelect={() => setLeaving(true)}>
            <LogOut aria-hidden="true" className="size-4 shrink-0" />
            Sign out
          </MenuItem>
        </div>
      </Menu>
      <SignOutDialog open={leaving} onClose={() => setLeaving(false)} />
    </>
  );
}

const ICON = "size-4 shrink-0 text-ink-muted";

/** The names while they fit on the line, and a count when they would not. */
function branchSummary(branches: readonly { name: string }[]): string {
  if (branches.length === 0) return "None yet";
  return branches.length <= 2
    ? branches.map((branch) => branch.name).join(", ")
    : String(branches.length);
}
