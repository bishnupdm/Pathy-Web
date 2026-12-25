"use client";

import { Building2, ChevronDown, LogOut, UserRound } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuItem, MenuLabel, MenuLink, MenuSeparator } from "@/components/ui/menu";

/**
 * Who is signed in, and the way out — docs/DESIGN.md §15, §61.
 *
 * ## There is no display name
 *
 * `GET /auth/me` returns `userId`, `email` and the active tenant's
 * `tenantCode`, `membershipId`, branches, roles and permissions. No user
 * display name, no laboratory name. So this shows an email and the
 * laboratory's code, and the avatar initials come from the email's local
 * part. Role name is available (`/profile` shows it) but is left off this
 * compact menu on purpose — it is one more fact than a trigger this size
 * can carry without crowding the email, which is the one that matters more
 * here.
 *
 * The missing display name is a recorded product gap, not an oversight
 * (docs/UI_IMPLEMENTATION_PLAN.md §O.1). Adding one is a schema change,
 * deferred to when self-service profile editing is built; nothing here may
 * be written to depend on one existing.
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
 */
export function UserMenu() {
  const { user, signOut, can } = useAuth();
  if (!user) return null;

  const tenant = user.activeTenant;
  const branchCount = tenant?.branches.length ?? 0;

  return (
    <Menu
      label={`Account: ${user.email}`}
      trigger={
        <>
          <Avatar email={user.email} />
          <span className="hidden max-w-[180px] truncate tablet:inline">{user.email}</span>
          <ChevronDown aria-hidden="true" className="size-3 shrink-0" />
        </>
      }
    >
      <div className="px-md py-sm">
        <p className="truncate text-body text-ink">{user.email}</p>
        {tenant ? (
          <p className="mt-xs text-caption text-ink-muted">
            <span className="font-mono">{tenant.tenantCode}</span>
            {" · "}
            {branchCount === 1 ? "1 branch" : `${String(branchCount)} branches`}
          </p>
        ) : null}
      </div>

      <MenuSeparator />
      <MenuLabel>Account</MenuLabel>

      <MenuLink href="/profile">
        <UserRound aria-hidden="true" className="size-4 shrink-0" />
        My account
      </MenuLink>

      {can("tenant:read") ? (
        <MenuLink href="/settings/account">
          <Building2 aria-hidden="true" className="size-4 shrink-0" />
          Lab account
        </MenuLink>
      ) : null}

      <MenuSeparator />
      <MenuLabel>Session</MenuLabel>

      <MenuItem onSelect={() => void signOut()}>
        <LogOut aria-hidden="true" className="size-4 shrink-0" />
        Sign out
      </MenuItem>
    </Menu>
  );
}
