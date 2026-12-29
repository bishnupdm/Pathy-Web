"use client";

import { useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { AMOUNT_PATTERN, formatMoney, subtractMoney, sumMoney, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextField } from "@/components/ui/field";
import { MoneySummary } from "@/components/ui/money-summary";
import type { Invoice } from "@/features/billing/types";
import { TestPicker } from "@/features/quick-bill/test-picker";
import { samplesForOrderItem } from "@/features/samples/lineage";
import type { Sample } from "@/features/samples/types";
import { includedIn, isPackageCharge, itemLabel } from "./types";
import type { Order, OrderItem } from "./types";
import type { Choice } from "./use-order-selection";

/** What `POST /orders/:id/tests` answers. */
export interface ChangedCase {
  order: Order;
  invoice: Invoice | null;
}

/** One thing somebody was charged for: a test, or a package with its tests. */
interface Charge {
  item: OrderItem;
  /** What it stands for on the test list, so the search can tell it is here. */
  ids: string[];
  included: OrderItem[];
  /** Why it has to stay. The server asks the same again, and knows more. */
  stays: string | null;
}

function chargesOf(order: Order, samples: readonly Sample[]): Charge[] {
  const live = order.items.filter((item) => item.status !== "CANCELLED");
  return live
    .filter((item) => isPackageCharge(item) || item.packageId === null)
    .map((item) => {
      const included = isPackageCharge(item) ? includedIn(live, item) : [];
      const tests = isPackageCharge(item) ? included : [item];
      const drawn = tests.some((test) =>
        samplesForOrderItem(samples, test.id).some(
          ({ status }) => status === "COLLECTED" || status === "RECEIVED",
        ),
      );
      return {
        item,
        included,
        ids: [item, ...included].flatMap((line) => line.testId ?? line.packageId ?? []),
        stays: tests.some((test) => test.status === "COMPLETED")
          ? "Result entered"
          : drawn
            ? "Sample collected"
            : null,
      };
    });
}

/**
 * Changing the tests on a case, and with them its bill
 * (docs/UI_IMPLEMENTATION_PLAN.md §BL).
 *
 * One request does all of it, so there is no half-changed case to explain: the
 * unpaid bill is cancelled, the tests change and another bill is made, or nothing
 * happens at all. The total shown is the browser's running total while a case is
 * being put together (`lib/money.ts`); the server works out its own.
 */
export function EditCaseDrawer({
  order,
  bill,
  samples,
  onClose,
  onSaved,
  onRefused,
}: {
  order: Order;
  /** The bill standing on the case, with nothing received on it. */
  bill: Invoice | null;
  /** Empty for a caller who may not see samples. */
  samples: readonly Sample[];
  onClose: () => void;
  onSaved: (changed: ChangedCase) => void;
  /** So the page behind shows what is really so. */
  onRefused: () => void;
}) {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<readonly Choice[]>([]);
  /** Null until somebody types in it: the server then keeps the old one. */
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);

  const charges = chargesOf(order, samples);
  const kept = charges.filter(({ item }) => !gone.has(item.id));
  const onCase = new Set(kept.flatMap((charge) => charge.ids));

  const gross = sumMoney([
    ...kept.map(({ item }) => item.price),
    ...added.map(({ item }) => item.price),
  ]);
  const onLines = sumMoney(kept.map(({ item }) => item.discount));
  // What was taken off at the counter, beyond the tests' own discounts.
  const agreed = bill === null ? "0.00" : subtractMoney(bill.discount, order.discountAmount);
  const counter = typed ?? agreed;
  const most = subtractMoney(gross, onLines);
  const empty = kept.length + added.length === 0;
  const discountProblem = empty
    ? undefined
    : counter.trim() !== "" && !AMOUNT_PATTERN.test(counter.trim())
      ? "An amount with at most two decimal places, and no minus sign."
      : toMinorUnits(counter) > toMinorUnits(most)
        ? `More than the ${formatMoney(most)} these tests cost.`
        : undefined;
  const discount = sumMoney([onLines, counter]);
  const tax = bill?.tax ?? "0.00";
  const total = sumMoney([subtractMoney(gross, discount), tax]);
  const before = bill?.total ?? order.netAmount;

  const changed =
    gone.size > 0 ||
    added.length > 0 ||
    (typed !== null && toMinorUnits(typed) !== toMinorUnits(agreed));

  function toggle({ item, ids }: Charge): void {
    const next = new Set(gone);
    if (next.delete(item.id)) {
      // Back on the case, so it must not be added a second time.
      setAdded(added.filter((choice) => !ids.includes(choice.item.id)));
    } else {
      next.add(item.id);
    }
    setGone(next);
    setError(null);
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (empty) {
      setError("A case needs at least one test. To take them all off, cancel the case.");
      return;
    }
    if (discountProblem !== undefined || sending.current) return;
    if (!changed) {
      onClose();
      return;
    }

    sending.current = true;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiData<ChangedCase>(`/api/v1/orders/${order.id}/tests`, {
          method: "POST",
          body: {
            add: added.map(({ kind, item }) =>
              kind === "test" ? { testId: item.id } : { packageId: item.id },
            ),
            remove: [...gone],
            ...(bill === null ? {} : { replaces: bill.id }),
            ...(bill === null || typed === null
              ? {}
              : { additionalDiscount: typed.trim() === "" ? "0" : typed.trim() }),
          },
        }),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not save. Check the connection and try again.",
      );
      onRefused();
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <Drawer
      open
      title="Edit case"
      description={`Case ${order.orderNumber}`}
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="edit-case"
            variant="primary"
            loading={saving}
            loadingLabel="Saving…"
          >
            Save changes
          </Button>
        </>
      }
    >
      <form
        id="edit-case"
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-xl"
      >
        {error === null ? null : <Alert tone="error">{error}</Alert>}

        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-sm">
          <h3 className="text-card-title text-ink">On this case</h3>
          <ul aria-label="Tests on this case" className="divide-y divide-border">
            {charges.map((charge) => (
              <ChargeRow
                key={charge.item.id}
                charge={charge}
                gone={gone.has(charge.item.id)}
                onToggle={() => toggle(charge)}
              />
            ))}
          </ul>
        </fieldset>

        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-sm">
          <h3 className="text-card-title text-ink">Add tests</h3>
          <TestPicker
            chosen={added}
            onChange={(next) => {
              setAdded(next);
              setError(null);
            }}
            already={onCase}
            listLabel="To be added"
          />
        </fieldset>

        {bill === null ? null : (
          <fieldset disabled={saving} className="min-w-0">
            <TextField
              label="Discount (₹)"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              error={discountProblem}
              value={typed ?? (toMinorUnits(agreed) === 0n ? "" : agreed)}
              onChange={(event) => setTyped(event.target.value)}
            />
          </fieldset>
        )}

        <MoneySummary
          caption="What the case will cost"
          rows={[
            ...(toMinorUnits(discount) > 0n || toMinorUnits(tax) > 0n
              ? [{ label: "Tests", value: formatMoney(gross) }]
              : []),
            ...(toMinorUnits(discount) > 0n
              ? [{ label: "Discount", value: formatMoney(discount), negative: true }]
              : []),
            ...(toMinorUnits(tax) > 0n ? [{ label: "Tax", value: formatMoney(tax) }] : []),
            {
              label: changed ? "New total" : "Total",
              value: empty || discountProblem !== undefined ? "—" : formatMoney(total),
              emphasis: true,
              note: changed ? `It was ${formatMoney(before)}` : undefined,
            },
          ]}
        />

        {bill === null || !changed ? null : (
          <p className="text-small text-ink-secondary">
            Bill {bill.invoiceNumber} will be cancelled, and a new bill made with a new number.
          </p>
        )}
      </form>
    </Drawer>
  );
}

function ChargeRow({
  charge: { item, included, stays },
  gone,
  onToggle,
}: {
  charge: Charge;
  gone: boolean;
  onToggle: () => void;
}) {
  const name = itemLabel(item);
  return (
    <li className="flex items-center gap-md py-sm">
      <div className="min-w-0 flex-1">
        <p className={`text-body break-words ${gone ? "text-ink-muted line-through" : "text-ink"}`}>
          {name}
        </p>
        {included.length === 0 ? null : (
          <p className="text-caption text-ink-muted">{included.map(itemLabel).join(", ")}</p>
        )}
      </div>
      <span
        data-numeric
        className={`shrink-0 text-body ${gone ? "text-ink-muted line-through" : "text-ink"}`}
      >
        {formatMoney(item.netAmount)}
      </span>
      <span className="flex w-[5.25rem] shrink-0 justify-end">
        {stays === null ? (
          // One button that changes its word, so focus stays where it was.
          <Button
            type="button"
            size="sm"
            aria-label={gone ? `Keep ${name}` : `Remove ${name}`}
            onClick={onToggle}
          >
            {gone ? "Keep" : "Remove"}
          </Button>
        ) : (
          <span className="text-right text-caption text-ink-muted">{stays}</span>
        )}
      </span>
    </li>
  );
}
