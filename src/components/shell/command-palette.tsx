"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search } from "lucide-react";

import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";
import { labelsOffered } from "@/features/samples/labels-offered";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { useDialog } from "@/components/ui/use-dialog";

/**
 * Global search and commands — docs/DESIGN.md §16.
 *
 * ## There is no search endpoint, and this does not pretend otherwise
 *
 * §16 asks for one box over patients, orders, visits, samples, reports and
 * invoices. No cross-entity search endpoint exists, and adding one is a
 * backend change this redesign is not permitted to make. So the palette
 * fans the query out to the **existing** per-resource list endpoints, each
 * with `search` and a small `pageSize`.
 *
 * That is six requests per query, which is the honest cost of not inventing
 * an endpoint. Three things keep it reasonable, and all three matter:
 *
 * 1. **Permission-gated.** A resource the caller cannot read is never
 *    requested — not requested and then hidden. `can(...)` is for rendering
 *    (it authorises nothing), but not issuing a request the server would
 *    refuse is simply correct.
 * 2. **Debounced**, so a typist produces one round of requests, not one per
 *    keystroke.
 * 3. **Aborted**, so a superseded round cannot resolve last and overwrite
 *    newer results.
 *
 * When a `GET /search` eventually exists, `runSearch` is the only function
 * that changes.
 *
 * ## Commands
 *
 * The palette also offers the handful of things people start cold, each
 * gated on the permission its screen needs.
 */
const DEBOUNCE_MS = 220;
const PER_RESOURCE = 5;
const MIN_QUERY = 2;

interface Hit {
  id: string;
  group: string;
  /** The identifier a person actually has in hand — a code, a barcode. */
  identifier: string;
  /** Who or what it belongs to. */
  title: string;
  /** One line of context. */
  meta?: string;
  href: string;
}

interface Command {
  id: string;
  label: string;
  href: string;
  permission: string;
}

const COMMANDS: readonly Command[] = [
  { id: "register", label: "Register a patient", href: "/patients", permission: "patient:create" },
  { id: "visits", label: "Open today's visits", href: "/visits", permission: "visit:read" },
  {
    id: "worklist",
    // Named as the rail names it, so the palette and the sidebar do not
    // offer the same destination under two words (UI-18).
    label: "Open the laboratory worklist",
    href: tabHref("laboratory"),
    permission: "result:read",
  },
  {
    id: "samples",
    label: "Open the collection worklist",
    href: tabHref("collection"),
    permission: "sample:read",
  },
  ...(labelsOffered()
    ? [
        {
          id: "labels",
          label: "Print sample labels",
          href: "/samples/labels",
          permission: "sample:read",
        },
      ]
    : []),
  {
    id: "report-register",
    // Named as the rail names it (`Reports`), so the palette and the
    // sidebar do not offer the same destination under two words (UI-18).
    // The path differs from the label deliberately — `/reports` is a
    // redirect carrying bookmarked filters into `/operations`.
    label: "Open today's reports",
    href: "/report-register",
    permission: "report:read",
  },
  { id: "billing", label: "Open the billing ledger", href: "/billing", permission: "billing:read" },
];

/** One row of a list response, narrowed to the fields the palette renders. */
interface RawRow {
  id?: string;
  patientCode?: string;
  firstName?: string;
  lastName?: string | null;
  phone?: string | null;
  orderNumber?: string;
  visitNumber?: string;
  barcode?: string;
  reportNumber?: string;
  invoiceNumber?: string;
  balanceAmount?: string;
  status?: string;
  priority?: string;
  patient?: { patientCode?: string; firstName?: string; lastName?: string | null } | null;
  order?: { orderNumber?: string } | null;
  sampleType?: { name?: string } | null;
}

function personName(row: { firstName?: string; lastName?: string | null } | null | undefined) {
  if (!row) return "";
  return [row.firstName, row.lastName].filter(Boolean).join(" ");
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { can } = useAuth();
  const { branchId } = useBranch();

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [cursor, setCursor] = useState(0);

  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useDialog(panelRef, { open, onClose, initialFocus: inputRef });

  const commands = useMemo(
    () =>
      COMMANDS.filter((command) => can(command.permission)).filter((command) =>
        query.trim() === ""
          ? true
          : command.label.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [can, query],
  );

  /**
   * Reopening starts clean, so the palette never shows the previous search.
   *
   * Adjusted during render rather than from an effect — the pattern
   * `use-paginated-list.ts` already uses for the same reason. An effect
   * would render the stale results once before clearing them, which is
   * exactly the flash this avoids.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setHits([]);
      setCursor(0);
    }
  }

  const trimmedQuery = query.trim();
  const active = trimmedQuery.length >= MIN_QUERY;

  useEffect(() => {
    if (!open) return;

    const trimmed = query.trim();
    // Nothing to search for. `visibleHits` below already renders as empty,
    // so there is no state to clear here — clearing it from an effect would
    // cascade a render on every keystroke under the threshold.
    if (trimmed.length < MIN_QUERY) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      void runSearch(trimmed, { can, branchId, signal: controller.signal })
        .then((found) => {
          setHits(found);
          setCursor(0);
          setSearching(false);
        })
        .catch(() => {
          // An abort is the normal case here — a newer keystroke superseded
          // this round. A genuine failure is treated the same way: the
          // palette is a shortcut, and a transient error in it must not
          // become an error dialog over the screen behind.
          if (!controller.signal.aborted) setSearching(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, can, branchId]);

  /**
   * Results only count once the query is long enough.
   *
   * Derived rather than cleared, so a query dropping below the threshold
   * needs no state change at all — and the stale hits are still in `hits`
   * if the user types the character straight back.
   */
  const visibleHits = useMemo(() => (active ? hits : []), [active, hits]);

  /**
   * The keyboard's flat view of everything selectable, hits before
   * commands — the same order they are rendered in.
   *
   * One array, built once, so a row's position is looked up rather than
   * counted with a mutable variable during render. The React Compiler
   * rejects that counter outright, and it was fragile besides: inserting a
   * section would have silently misaligned every index after it.
   */
  const rows = useMemo(
    () => [
      ...visibleHits.map((hit) => ({ key: hit.id, href: hit.href })),
      ...commands.map((command) => ({ key: `cmd-${command.id}`, href: command.href })),
    ],
    [visibleHits, commands],
  );

  if (!open) return null;

  function go(href: string) {
    onClose();
    router.push(href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (rows.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((value) => (value + 1) % rows.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((value) => (value - 1 + rows.length) % rows.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = rows[cursor];
      if (target) go(target.href);
    }
  }

  const grouped = groupHits(visibleHits);
  // A row's keyboard position is its index in `rows`, looked up rather than
  // counted. `rows` is hits-then-commands in render order, so the lookups
  // below are exact without any shared mutable state.
  const commandOffset = visibleHits.length;

  return (
    <div className="fixed inset-0 z-(--z-overlay) flex items-start justify-center px-lg pt-[12vh]">
      <div className="absolute inset-0 bg-ink/32" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        tabIndex={-1}
        className="relative flex max-h-[70dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl bg-surface shadow-dialog outline-none"
      >
        <div className="flex items-center gap-md border-b border-border px-lg">
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          <label htmlFor="command-palette-input" className="sr-only-label">
            Search patients, cases, samples, visits, reports and bills
          </label>
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search patients, cases, samples…"
            autoComplete="off"
            className="h-[52px] w-full bg-transparent text-body text-ink outline-none placeholder:text-ink-disabled"
          />
          {searching ? <span className="text-caption text-ink-muted">Searching…</span> : null}
        </div>

        <div className="flex-1 overflow-y-auto py-xs">
          {grouped.map(([group, groupHitsList]) => (
            <section key={group}>
              <p className="px-lg pt-md pb-xs text-caption font-semibold text-ink-muted">{group}</p>
              {groupHitsList.map((hit) => (
                <Row
                  key={hit.id}
                  active={visibleHits.indexOf(hit) === cursor}
                  onSelect={() => go(hit.href)}
                  identifier={hit.identifier}
                  title={hit.title}
                  meta={hit.meta}
                />
              ))}
            </section>
          ))}

          {commands.length > 0 ? (
            <section>
              <p className="px-lg pt-md pb-xs text-caption font-semibold text-ink-muted">Go to</p>
              {commands.map((command, position) => (
                <Row
                  key={command.id}
                  active={commandOffset + position === cursor}
                  onSelect={() => go(command.href)}
                  title={command.label}
                />
              ))}
            </section>
          ) : null}

          {active && !searching && visibleHits.length === 0 ? (
            <p className="px-lg py-xl text-small text-ink-muted">
              Nothing matches “{trimmedQuery}”.
            </p>
          ) : null}
        </div>

        <footer className="flex items-center gap-lg border-t border-border px-lg py-sm text-caption text-ink-muted">
          <span className="flex items-center gap-xs">
            <Key>↑</Key>
            <Key>↓</Key>
            to move
          </span>
          <span className="flex items-center gap-xs">
            <Key>
              <CornerDownLeft aria-hidden="true" className="size-3" />
            </Key>
            to open
          </span>
          <span className="flex items-center gap-xs">
            <Key>Esc</Key>
            to close
          </span>
        </footer>
      </div>
    </div>
  );
}

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[20px] items-center justify-center rounded-sm border border-border bg-surface-subtle px-xs py-[1px] font-sans text-caption text-ink-secondary">
      {children}
    </kbd>
  );
}

function Row({
  active,
  onSelect,
  identifier,
  title,
  meta,
}: {
  active: boolean;
  onSelect: () => void;
  identifier?: string;
  title: string;
  meta?: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      // Mouse hover does not move the keyboard cursor: a pointer resting on
      // the list while someone arrows through it would fight them.
      className={
        "flex w-full items-center gap-md px-lg py-sm text-left transition-colors duration-fast " +
        (active ? "bg-primary-soft" : "hover:bg-surface-subtle")
      }
    >
      {identifier ? (
        <span className="shrink-0 font-mono text-small text-primary">{identifier}</span>
      ) : null}
      <span className="min-w-0 flex-1 truncate text-body text-ink">{title}</span>
      {meta ? <span className="shrink-0 text-caption text-ink-muted">{meta}</span> : null}
    </button>
  );
}

function groupHits(hits: readonly Hit[]): [string, Hit[]][] {
  const order = ["Patients", "Cases", "Samples", "Visits", "Reports", "Bills"];
  const map = new Map<string, Hit[]>();
  for (const hit of hits) {
    const bucket = map.get(hit.group);
    if (bucket) bucket.push(hit);
    else map.set(hit.group, [hit]);
  }
  return order
    .filter((group) => map.has(group))
    .map((group) => [group, map.get(group) ?? []] as [string, Hit[]]);
}

/**
 * The fan-out.
 *
 * The single place that knows there is no `/search`. When one exists, this
 * becomes one request and nothing else in the palette changes.
 */
async function runSearch(
  search: string,
  {
    can,
    branchId,
    signal,
  }: { can: (permission: string) => boolean; branchId: string; signal: AbortSignal },
): Promise<Hit[]> {
  const common = { search, pageSize: PER_RESOURCE, branchId: branchFilter(branchId) };

  /** One resource, or nothing at all when the caller may not read it. */
  async function ask(permission: string, resource: string): Promise<RawRow[]> {
    if (!can(permission)) return [];
    try {
      const result = await apiRequest<RawRow[]>(`/api/v1/${resource}`, {
        query: common,
        signal,
      });
      return result.data;
    } catch {
      // One resource failing must not blank the other five.
      return [];
    }
  }

  const [patients, orders, samples, visits, reports, invoices] = await Promise.all([
    // Patients are not branch-scoped — a person is registered to the
    // laboratory, not to a location — so this one drops the filter.
    can("patient:read")
      ? apiRequest<RawRow[]>("/api/v1/patients", {
          query: { search, pageSize: PER_RESOURCE },
          signal,
        })
          .then((result) => result.data)
          .catch(() => [])
      : Promise.resolve([]),
    ask("order:read", "orders"),
    ask("sample:read", "samples"),
    ask("visit:read", "visits"),
    ask("report:read", "reports"),
    ask("billing:read", "invoices"),
  ]);

  const hits: Hit[] = [];

  for (const row of patients) {
    if (!row.id) continue;
    hits.push({
      id: `patient-${row.id}`,
      group: "Patients",
      identifier: row.patientCode ?? "",
      title: personName(row) || "Unnamed patient",
      meta: row.phone ?? undefined,
      href: `/patients/${row.id}`,
    });
  }

  for (const row of orders) {
    if (!row.id) continue;
    hits.push({
      id: `order-${row.id}`,
      group: "Cases",
      identifier: row.orderNumber ?? "",
      title: personName(row.patient) || "—",
      meta: row.priority && row.priority !== "ROUTINE" ? row.priority : undefined,
      href: `/orders/${row.id}`,
    });
  }

  for (const row of samples) {
    if (!row.id) continue;
    hits.push({
      id: `sample-${row.id}`,
      group: "Samples",
      identifier: row.barcode ?? "",
      title: row.sampleType?.name ?? "Specimen",
      meta: row.order?.orderNumber ?? undefined,
      href: `/samples/${row.id}`,
    });
  }

  for (const row of visits) {
    if (!row.id) continue;
    hits.push({
      id: `visit-${row.id}`,
      group: "Visits",
      identifier: row.visitNumber ?? "",
      title: personName(row.patient) || "—",
      meta: row.status ?? undefined,
      // Visits have no detail route of their own; the list is where a visit
      // is worked with.
      href: "/visits",
    });
  }

  for (const row of reports) {
    if (!row.id) continue;
    hits.push({
      id: `report-${row.id}`,
      group: "Reports",
      identifier: row.reportNumber ?? "",
      title: personName(row.patient) || "—",
      meta: row.status ?? undefined,
      href: `/reports/${row.id}`,
    });
  }

  for (const row of invoices) {
    if (!row.id) continue;
    hits.push({
      id: `invoice-${row.id}`,
      group: "Bills",
      identifier: row.invoiceNumber ?? "",
      // A decimal string straight from the server. Never parsed, never
      // added to (AGENTS.md, Money).
      title: row.balanceAmount ? `Balance ${row.balanceAmount}` : "Bill",
      meta: row.status ?? undefined,
      href: `/billing/${row.id}`,
    });
  }

  return hits;
}
