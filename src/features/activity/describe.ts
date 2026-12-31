import { formatDateTime } from "@/lib/format";

/** One entry of the activity log — docs/API.md §24. */
export interface ActivityEntry {
  id: string;
  actorName: string;
  entity: string;
  entityLabel: string | null;
  action: string;
  changes: { fields: { field: string; from: unknown; to: unknown }[]; sent: unknown } | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

/** What the log can be narrowed to, and the records each one covers. */
export const AREAS = [
  { value: "sign-in", label: "Sign-ins and passwords", entities: "account" },
  { value: "patients", label: "Patients and visits", entities: "patients,visits" },
  { value: "cases", label: "Cases and samples", entities: "orders,samples,referrals" },
  { value: "results", label: "Results", entities: "order-items,results" },
  { value: "reports", label: "Reports", entities: "reports,deliveries" },
  { value: "money", label: "Bills, payments and expenses", entities: "invoices,payments,expenses" },
  { value: "people", label: "Members and branches", entities: "members,roles,branches" },
  {
    value: "account",
    label: "Plan, lab data and support",
    entities: "plan,agreements,data,tickets",
  },
  {
    value: "settings",
    label: "Tests and settings",
    entities:
      "tests,packages,departments,doctors,containers,sample-types,organisms,antibiotics," +
      "narrative-templates,external-laboratories,external-test-mappings,branding,document-templates",
  },
] as const;

const NOUNS: Record<string, string> = {
  patients: "patient",
  visits: "visit",
  orders: "case",
  "order-items": "result",
  results: "result",
  samples: "sample",
  reports: "report",
  deliveries: "report delivery",
  invoices: "bill",
  payments: "payment",
  expenses: "expense",
  referrals: "outside lab request",
  members: "member",
  roles: "role",
  branches: "branch",
  doctors: "doctor",
  tests: "test",
  packages: "package",
  departments: "department",
  containers: "container",
  "sample-types": "sample type",
  organisms: "organism",
  antibiotics: "antibiotic",
  "narrative-templates": "text template",
  "external-laboratories": "outside lab",
  "external-test-mappings": "outside lab test",
  branding: "lab details",
  "document-templates": "document template",
  tickets: "support ticket",
};

const ACTIONS: Record<string, string> = {
  "account sign-in": "Signed in",
  "account sign-in.failed": "Failed sign-in",
  "account sign-in.locked": "Sign-in locked after too many tries",
  "account password.change": "Changed their password",
  "account password.reset": "Reset their password by email",
  "account profile.update": "Changed their own details",
  "account two-step.on": "Turned on two-step sign-in",
  "account two-step.off": "Turned off two-step sign-in",
  "account two-step.recovery-code": "Signed in with a recovery code",
  "patients delivery-consent.update": "Changed report sending consent",
  "orders cancel": "Cancelled case",
  "orders tests": "Changed the tests on case",
  "orders items": "Added a test to case",
  "orders items.update": "Changed a test on case",
  "orders items.status.update": "Changed a test's status on case",
  "orders report": "Generated report",
  "invoices create": "Made bill",
  "invoices cancel": "Cancelled bill",
  "payments create": "Took payment",
  "payments void": "Voided payment",
  "expenses void": "Removed expense",
  "samples collect": "Collected sample",
  "samples receive": "Received sample",
  "samples reject": "Rejected sample",
  "results acknowledge": "Recorded a critical value call",
  "reports release": "Released report",
  "reports amend": "Amended report",
  "reports deliveries": "Sent report",
  "reports whatsapp-message": "Opened WhatsApp to send report",
  "deliveries retry": "Tried sending report again",
  "members create": "Added member",
  "members permissions.update": "Changed access of member",
  "members branches.update": "Changed branches of member",
  "members reset-password": "Reset password of member",
  "tests import": "Imported tests",
  "branding logo": "Changed the lab logo",
  "plan choose": "Chose a plan",
  "plan cancel": "Cancelled the plan",
  "plan details.update": "Changed the billing details for the plan",
  "plan pay": "Opened the payment page for the plan",
  "plan check": "Checked for a payment for the plan",
  "agreements accept": "Accepted the terms",
  "data export": "Downloaded the lab's data",
  "data close": "Asked for the lab to be closed",
  "data stay": "Decided to keep the lab open",
  "tickets create": "Raised support ticket",
};

/** The three kinds of result share their verbs. */
const RESULT_ACTIONS: Record<string, string> = {
  submit: "Submitted result",
  review: "Started checking result",
  verify: "Verified result",
  reject: "Sent result back",
  amend: "Amended result",
  "apply-template": "Applied a template to result",
  unit: "Changed a unit in test",
};

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const words = (text: string): string => text.replace(/[-_.]/g, " ").replace(/\s+/g, " ").trim();

/** What somebody did, in words. A route nobody has named yet still reads. */
export function describeAction({ entity, action }: Pick<ActivityEntry, "entity" | "action">) {
  const known = ACTIONS[`${entity} ${action}`];
  if (known) return known;

  const noun = NOUNS[entity] ?? words(entity);
  if (entity === "order-items") {
    const step = action.split(".").at(-1) ?? "";
    if (RESULT_ACTIONS[step]) return RESULT_ACTIONS[step];
    return step === "referral" ? "Sent test to an outside lab" : "Saved result";
  }
  if (action === "create") return `Added ${noun}`;
  if (action === "update") return `Changed ${noun}`;
  if (action === "delete") return `Removed ${noun}`;
  if (action === "status.update") return `Changed status of ${noun}`;
  return `${sentence(noun)}: ${words(action)}`;
}

export const isWarning = (entry: ActivityEntry): boolean =>
  entry.entity === "account" && /^sign-in\.(failed|locked)$/.test(entry.action);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Nothing for an internal id: it names a record nobody can look up by it. */
function textOf(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (UUID.test(value)) return null;
    return INSTANT.test(value) ? formatDateTime(value) : value;
  }
  // `was` is what the screen showed before, not something anybody typed, and
  // nor is the unit beside it.
  const inner = (
    Array.isArray(value)
      ? value
      : Object.entries(value).flatMap(([key, item]) =>
          key === "was" || (key === "unit" && Object.hasOwn(value, "was")) ? [] : [item as unknown],
        )
  )
    .map((item: unknown) => (item === null || item === "" ? null : textOf(item)))
    .filter((text) => text !== null);
  if (inner.length > 0) return inner.join(", ");
  return Array.isArray(value) && value.length > 0
    ? `${String(value.length)} ${value.length === 1 ? "item" : "items"}`
    : null;
}

const labelOf = (field: string): string =>
  sentence(words(field.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()));

export interface Detail {
  label: string;
  from: string | null;
  to: string;
}

/** The values that moved, then whatever else was typed in. */
export function detailsOf({ changes }: Pick<ActivityEntry, "changes">): Detail[] {
  if (!changes) return [];

  const moved = changes.fields.flatMap(({ field, from, to }) => {
    const [before, after] = [textOf(from), textOf(to)];
    return before === null || after === null
      ? []
      : [{ label: labelOf(field), from: before, to: after }];
  });

  const shown = new Set(moved.map((detail) => detail.label));
  const sent = typeof changes.sent === "object" && changes.sent !== null ? changes.sent : {};
  const typed = Object.entries(sent).flatMap(([field, value]) => {
    const label = labelOf(field);
    const text = textOf(value);
    return /^expected(Version|Revision)$/.test(field) ||
      shown.has(label) ||
      text === null ||
      text === "empty"
      ? []
      : [{ label, from: null, to: text }];
  });
  return [...moved, ...typed];
}

/** "Chrome on Windows", from what a browser says about itself. */
export function deviceOf(userAgent: string | null): string {
  if (!userAgent) return "Unknown";
  const find = (names: readonly (readonly [RegExp, string])[]) =>
    names.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find([
    [/Edg\//, "Edge"],
    [/OPR\//, "Opera"],
    [/Firefox\//, "Firefox"],
    [/Chrome\//, "Chrome"],
    [/Safari\//, "Safari"],
  ]);
  const system = find([
    [/Android/, "Android"],
    [/iPhone|iPad/, "iPhone or iPad"],
    [/Windows/, "Windows"],
    [/Mac OS X/, "Mac"],
    [/Linux/, "Linux"],
  ]);
  return [browser, system].filter(Boolean).join(" on ") || "Unknown";
}

/** The reader's own midnight, as the instant the server compares. */
export function startOfDay(date: string, plusDays = 0): string | undefined {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day + plusDays).toISOString();
}
