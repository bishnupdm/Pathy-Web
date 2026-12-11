"use client";

import { apiData } from "@/lib/api-client";
import type { Invoice } from "./types";

/**
 * Bill an order — `POST /api/v1/invoices { orderId }`.
 *
 * **No amount travels with it.** The invoice takes its subtotal and the
 * order's line discounts from the order itself, in SQL (docs/PHASES.md §15),
 * and `invoices.total` and `balance_amount` are generated columns. A client
 * that sent a figure would be asserting one the server is going to compute
 * anyway — and would be the first place in this product where money arrived
 * from a browser.
 *
 * One function because two gestures raise an invoice from the registration
 * workspace: the billing section's own `Raise the invoice`, and
 * `Place order & record payment`, which raises one as the second step of a
 * single chain. A second copy of this body is how an amount eventually
 * creeps into it.
 */
export function raiseInvoice(orderId: string): Promise<Invoice> {
  return apiData<Invoice>("/api/v1/invoices", { method: "POST", body: { orderId } });
}
