"use client";

import { ChevronDown, LogOut } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";

/**
 * Who is signed in, and the way out — docs/DESIGN.md §15, §61.
 *
 * ## There is no display name
 *
 * `GET /auth/me` returns `userId`, `email` and the active tenant's
 * `tenantCode`, `membershipId`, branches and permissions. No user display
 * name, no role name, no laboratory name. So this shows an email and the
 * laboratory's code, and the avatar initials come from the email's local
 * part.
 *
 * That is a recorded product gap, not an oversight
 * (docs/UI_IMPLEMENTATION_PLAN.md §O.1). Adding a display name is an API
 * change and out of scope for the redesign; nothing here may be written to
 * depend on one existing.
 */
export function UserMenu() {
  const { user, signOut } = useAuth();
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
      <MenuLabel>Session</MenuLabel>

      <MenuItem onSelect={() => void signOut()}>
        <LogOut aria-hidden="true" className="size-4 shrink-0" />
        Sign out
      </MenuItem>
    </Menu>
  );
}

/**
 * Initials from the email's local part.
 *
 * Decorative and `aria-hidden`: the menu's own label already carries the
 * address, and two letters read aloud would be noise. Falls back to one
 * character rather than rendering an empty circle.
 */
function Avatar({ email }: { email: string }) {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._-]+/).filter(Boolean);
  const initials =
    parts.length >= 2 ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` : local.slice(0, 2) || "?";

  return (
    <span
      aria-hidden="true"
      className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-primary-soft text-caption font-semibold text-primary uppercase"
    >
      {initials}
    </span>
  );
}
