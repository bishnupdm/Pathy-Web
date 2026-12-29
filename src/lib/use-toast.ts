"use client";

import { createContext, useContext } from "react";

/**
 * Lightweight confirmation that something **already happened on the
 * server** — docs/DESIGN.md §46.
 *
 * ## The honesty rule
 *
 * A toast reports a completed server outcome, never an intention. "Payment
 * recorded" is shown after the response arrives, not when the request is
 * sent. That is a correctness rule rather than a style one: the server is
 * the authority (docs/PRD.md §15), and it is also what keeps toasts truthful
 * once Phase 13 makes an unsent change a real possibility — an offline write
 * is a queued change, not a recorded payment, and must never be toasted as
 * one.
 *
 * ## Toast or alert
 *
 * Something succeeded and the user can carry on → toast.
 * Something needs their attention before they proceed → `Alert`.
 *
 * §46: an error requiring action must not disappear on its own. An `error`
 * toast therefore never auto-dismisses; prefer an `Alert` in the page for
 * anything the user has to fix.
 */
export type ToastTone = "success" | "info" | "warning" | "error";

export interface Toast {
  id: string;
  tone: ToastTone;
  message: string;
  /** One line of detail — an identifier, a count, the server's own words. */
  detail?: string;
  /** The one thing to do about it. Pressing it puts the toast away. */
  action?: { label: string; onPress: () => void };
}

export interface ToastApi {
  /** Returns the toast's id, so a caller can dismiss it early. */
  show: (toast: Omit<Toast, "id">) => string;
  success: (message: string, detail?: string) => string;
  error: (message: string, detail?: string) => string;
  dismiss: (id: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>");
  return context;
}
