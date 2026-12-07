import { actionLabel, groupPermissions } from "@/features/administration/types";

/**
 * "What am I allowed to do here", from a flat list of permission codes.
 *
 * ## Why this is not the role screen's catalogue
 *
 * `GET /permissions` carries a human description for every code — "View
 * patient records" rather than `patient:read` — and it requires `role:read`,
 * which a technician does not hold. So a profile screen cannot ask for it:
 * the one person who would most like to know what their access means is the
 * one person the catalogue is closed to.
 *
 * The session payload's `permissions` array is what is available, and it is
 * enough to say *which* resources and *which* actions. The grouping and the
 * action wording are deliberately the **same functions the role editor
 * uses**, so a permission does not read as one thing on the role screen and
 * another on a profile.
 *
 * Nothing here authorises anything. `useAuth().can(...)` is for rendering,
 * and this only describes the list the server resolved for this request
 * (docs/UI_UX.md §9.1).
 */

/**
 * The noun each code's resource prefix is called on screen.
 *
 * Named after what the application calls the thing, not after the prefix:
 * `user:*` governs memberships and the rail calls that screen "Members"
 * (docs/API.md §11.1), and `masterdata:*` is a word from the schema that
 * §S.4.1 took out of the navigation.
 *
 * A prefix missing here is title-cased rather than dropped — a code added to
 * the server catalogue must still be listed on the screen that claims to say
 * what you may do.
 */
const RESOURCE_LABELS: Record<string, string> = {
  tenant: "Laboratory settings",
  branch: "Branches",
  user: "Members",
  role: "Roles",
  masterdata: "Laboratory configuration",
  doctor: "Referring doctors",
  patient: "Patients",
  visit: "Visits",
  order: "Orders",
  sample: "Samples",
  result: "Results",
  report: "Reports",
  billing: "Invoices",
  payment: "Payments",
  dashboard: "Dashboards",
  audit: "Audit trail",
};

/** One resource, and the actions this session may take on it. */
export interface ResourceGrant {
  /** The code's prefix — `patient` for `patient:read`. */
  readonly resource: string;
  readonly label: string;
  /** "Read", "Create" — as the role editor labels them. */
  readonly actions: readonly string[];
}

export interface PermissionGroupSummary {
  readonly label: string;
  readonly resources: readonly ResourceGrant[];
}

/**
 * Codes, grouped the way the role editor groups them and then collapsed to
 * one row per resource.
 *
 * Forty-odd codes listed flat is a wall an administrator cannot read, and
 * the question behind the screen is "what can I do to a patient", which is
 * a sentence about a resource rather than about a code.
 */
export function summarisePermissions(codes: readonly string[]): PermissionGroupSummary[] {
  // Sorted here rather than trusted from the wire: `/auth/me` happens to
  // sort, and a display order that silently depends on that would reorder
  // itself the day it stops.
  const sorted = [...codes].sort().map((code) => ({ code, description: null }));

  return groupPermissions(sorted).map((group) => {
    const byResource = new Map<string, string[]>();

    for (const { code } of group.permissions) {
      const resource = code.split(":")[0] ?? code;
      const existing = byResource.get(resource);
      if (existing) existing.push(actionLabel(code));
      else byResource.set(resource, [actionLabel(code)]);
    }

    return {
      label: group.label,
      resources: [...byResource].map(([resource, actions]) => ({
        resource,
        label: RESOURCE_LABELS[resource] ?? resource.charAt(0).toUpperCase() + resource.slice(1),
        actions,
      })),
    };
  });
}
