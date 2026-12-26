/** A person's access to this laboratory (docs/API.md §11.1). */
export interface Member {
  membershipId: string;
  userId: string;
  email: string;
  name: string;
  phone: string | null;
  /** Access to this laboratory — the only status manageable here. */
  status: MemberStatus;
  /** The person's platform account. Read-only for a tenant administrator. */
  accountStatus: MemberStatus;
  /**
   * Whether this person owns the laboratory account.
   *
   * One member per laboratory. They hold every permission by owning it
   * rather than by being granted it, so the server refuses any change to
   * their permissions or their access — and this screen renders ownership
   * where it would otherwise render those controls (docs/DESIGN.md §64).
   */
  isOwner: boolean;
  /**
   * The permission codes this person holds, granted to the membership
   * directly.
   *
   * It was a list of role names until 2026-12-25, when access became
   * something a laboratory configures per employee (migration
   * `PerMemberPermissions`). The codes are the same strings the server
   * checks, so a screen counts and groups what is actually enforced. For the
   * account owner it is the whole catalogue.
   */
  permissions: string[];
  branches: { id: string; name: string; code: string }[];
  createdAt: string;
}

export const MEMBER_STATUSES = ["ACTIVE", "SUSPENDED", "INACTIVE"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const MEMBER_STATUS_LABEL: Record<MemberStatus, string> = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  INACTIVE: "Retired",
};

/**
 * Suspended reads as a warning rather than a failure: it is a deliberate,
 * reversible act, not something that went wrong (docs/DESIGN.md §6).
 */
export const MEMBER_STATUS_TONE = {
  ACTIVE: "completed",
  SUSPENDED: "verification",
  INACTIVE: "neutral",
} as const;

/** The answer to an invitation — see `CredentialNotice`. */
export interface MemberCredential {
  member: Member;
  /** Present exactly once, and null when the account already existed. */
  temporaryPassword: string | null;
  existingAccount: boolean;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  status: "ACTIVE" | "INACTIVE";
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
}

export interface PermissionDefinition {
  code: string;
  description: string | null;
}

/**
 * How the permission catalogue is grouped on the role screen.
 *
 * The server sends a flat list — the grouping carries no authorisation
 * meaning and the API is right not to imply one. But forty-odd checkboxes in
 * one column is unreadable, and the thing an administrator is actually
 * thinking is "what should a receptionist be able to touch", so the codes are
 * grouped here by the part of the day they belong to.
 *
 * Order matters: it runs roughly in workflow order, with configuration last,
 * mirroring the sidebar (docs/DESIGN.md §77).
 */
export const PERMISSION_GROUPS: readonly { label: string; prefixes: readonly string[] }[] = [
  { label: "Patients and visits", prefixes: ["patient", "visit"] },
  { label: "Cases", prefixes: ["order"] },
  { label: "Billing and payments", prefixes: ["billing", "payment"] },
  { label: "Business and expenses", prefixes: ["business", "expense"] },
  { label: "Samples", prefixes: ["sample"] },
  { label: "Results", prefixes: ["result"] },
  { label: "Reports", prefixes: ["report"] },
  { label: "Outside laboratories", prefixes: ["externallab", "referral", "externalcost"] },
  { label: "Laboratory configuration", prefixes: ["masterdata", "doctor"] },
  { label: "Administration", prefixes: ["tenant", "branch", "user", "role"] },
  { label: "Oversight", prefixes: ["dashboard", "audit"] },
];

/** The catalogue, grouped. Anything unrecognised is listed rather than dropped. */
export function groupPermissions(
  catalogue: readonly PermissionDefinition[],
): { label: string; permissions: PermissionDefinition[] }[] {
  const remaining = new Map(catalogue.map((entry) => [entry.code, entry]));
  const groups: { label: string; permissions: PermissionDefinition[] }[] = [];

  for (const group of PERMISSION_GROUPS) {
    const permissions: PermissionDefinition[] = [];
    for (const entry of catalogue) {
      const prefix = entry.code.split(":")[0] ?? "";
      if (group.prefixes.includes(prefix) && remaining.delete(entry.code)) {
        permissions.push(entry);
      }
    }
    if (permissions.length > 0) groups.push({ label: group.label, permissions });
  }

  // A code added to the server catalogue without being grouped here must
  // still be grantable — silently hiding one would make a role editor that
  // cannot express what the API enforces.
  if (remaining.size > 0) {
    groups.push({ label: "Other", permissions: [...remaining.values()] });
  }

  return groups;
}

/** `patient:create` → "Create". The group heading already carries the noun. */
export function actionLabel(code: string): string {
  const action = code.split(":")[1] ?? code;
  return action.charAt(0).toUpperCase() + action.slice(1);
}

/**
 * What a permission lets somebody do, in the words the screens use.
 *
 * The server's own description, except where it says "order", "invoice" or
 * "user" for what every screen calls a case, a bill and a member.
 */
const PERMISSION_WORDS: Readonly<Record<string, string>> = {
  "order:create": "Create cases",
  "order:read": "View cases",
  "order:update": "Change cases",
  "order:cancel": "Cancel cases",
  "billing:read": "View bills and dues",
  "billing:create": "Create bills",
  "user:read": "View members and their access",
  "user:manage": "Add members and change their access",
};

export function permissionLabel({ code, description }: PermissionDefinition): string {
  return PERMISSION_WORDS[code] ?? description ?? code;
}

export function permissionCount(count: number): string {
  if (count === 0) return "Not configured";
  return count === 1 ? "1 permission" : `${String(count)} permissions`;
}

/** Where one member's permissions are configured. */
export const accessHref = (membershipId: string): string =>
  `/settings/members/${membershipId}/access`;
