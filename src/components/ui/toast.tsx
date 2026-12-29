"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { ToastContext } from "@/lib/use-toast";
import type { Toast, ToastApi, ToastTone } from "@/lib/use-toast";

import { Button } from "./button";
import { IconButton } from "./icon-button";

/**
 * The toast host — docs/DESIGN.md §46.
 *
 * Mounted once, in the authenticated shell. See `lib/use-toast.ts` for when
 * a toast is the right channel and when an `Alert` is.
 *
 * ## Two live regions, not one
 *
 * Successes are polite: they wait for a pause rather than cutting across
 * whatever is being read. Errors are assertive. A single region would force
 * one politeness on both, and the wrong choice either interrupts a
 * technician mid-value or lets a failure go unannounced.
 *
 * ## Errors do not expire
 *
 * §46: "Errors requiring user action should not disappear immediately." An
 * error toast stays until dismissed.
 */
const DEFAULT_DURATION_MS = 5000;

const TONES: Record<ToastTone, { surface: string; icon: ComponentType<{ className?: string }> }> = {
  success: { surface: "bg-success-soft text-success", icon: CheckCircle2 },
  info: { surface: "bg-info-soft text-info", icon: Info },
  warning: { surface: "bg-warning-soft text-warning", icon: AlertTriangle },
  error: { surface: "bg-error-soft text-error", icon: XCircle },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Timers are held outside state: a pending dismissal is not something the
  // UI renders, and putting it in state would re-run the effect that owns it.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = `${String(Date.now())}-${Math.random().toString(36).slice(2, 9)}`;
      setToasts((current) => [...current, { ...toast, id }]);

      if (toast.tone !== "error") {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), DEFAULT_DURATION_MS),
        );
      }
      return id;
    },
    [dismiss],
  );

  // Clear every pending timer on unmount so a navigation away does not leave
  // a setState aimed at a gone component.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (message, detail) => show({ tone: "success", message, detail }),
      error: (message, detail) => show({ tone: "error", message, detail }),
      dismiss,
    }),
    [show, dismiss],
  );

  const polite = toasts.filter((toast) => toast.tone !== "error");
  const assertive = toasts.filter((toast) => toast.tone === "error");

  return (
    <ToastContext.Provider value={api}>
      {children}

      {/* `no-print`: a transient notice is not part of a label sheet or a
          report. Bottom-centre on a phone, bottom-right on a workstation, and
          above the buttons at the foot of a drawer: an error stays until it is
          dismissed, and would keep somebody from pressing Save again. */}
      <div className="no-print pointer-events-none fixed inset-x-lg bottom-lg z-(--z-toast) flex flex-col items-stretch gap-sm tablet:inset-x-auto tablet:right-xxl tablet:bottom-xxl tablet:w-[380px] [body:has([role=dialog])_&]:bottom-[88px]">
        <div aria-live="polite" aria-atomic="false" className="flex flex-col gap-sm">
          {polite.map((toast) => (
            <ToastRow key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>
        <div aria-live="assertive" aria-atomic="false" className="flex flex-col gap-sm">
          {assertive.map((toast) => (
            <ToastRow key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastRow({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const { surface, icon: Icon } = TONES[toast.tone];

  return (
    <div
      // The container is `pointer-events-none` so it never blocks the page
      // behind it; each toast re-enables them for its own dismiss button.
      className={`pointer-events-auto flex items-start gap-md rounded-xl px-lg py-md shadow-popover ${surface}`}
    >
      <Icon aria-hidden="true" className="mt-[2px] size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium">{toast.message}</p>
        {toast.detail ? <p className="mt-xs text-small opacity-80">{toast.detail}</p> : null}
        {toast.action ? (
          <Button
            size="sm"
            className="mt-sm"
            onClick={() => {
              onDismiss(toast.id);
              toast.action?.onPress();
            }}
          >
            {toast.action.label}
          </Button>
        ) : null}
      </div>
      <IconButton
        size="sm"
        label="Dismiss"
        icon={<X aria-hidden="true" className="size-4" />}
        onClick={() => onDismiss(toast.id)}
        className="-mr-xs text-current hover:bg-ink/8"
      />
    </div>
  );
}
