"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import { IconButton } from "@/components/ui/icon-button";
import { Modal } from "@/components/ui/modal";

interface Notice {
  /** The same each time, so that one somebody closed stays closed. */
  id: string;
  kind: "NOTICE" | "MAINTENANCE" | "PLAN" | "AGREEMENT" | "CLOSING";
  title: string;
  message: string;
  /** Still true, so it cannot be closed. */
  stays: boolean;
}

const ASK_EVERY_MS = 5 * 60_000;
/** About what fits in two lines on a telephone, and on anything wider. */
const FITS_PHONE = 90;
const FITS = 220;

/** Where the owner puts it right. Nobody else can, so nobody else is sent. */
const FIX: Partial<Record<Notice["kind"], { href: string; label: string }>> = {
  PLAN: { href: "/settings/plan", label: "Plan and payments" },
  AGREEMENT: { href: "/settings/agreements", label: "Read and accept" },
  CLOSING: { href: "/settings/your-data", label: "Your data" },
};

/** Each person's own: a reception desk is shared, and the next one has not read it. */
const keyOf = (userId: string) => `labman.notices.closed.${userId}`;

function closedBy(userId: string): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(keyOf(userId)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * What everybody here should know, across the top of every page (docs/API.md
 * §26): a message from the people who run the software, maintenance, or the
 * laboratory's own plan running out.
 *
 * One line, whatever there is to say. The rest are behind a button.
 */
export function Notices() {
  const { user } = useAuth();
  const userId = user?.userId ?? "";
  const owner = user?.activeTenant?.isOwner === true;
  const { data, reload } = useApi<Notice[]>("/api/v1/account/notices");
  const [closed, setClosed] = useState(() => closedBy(userId));
  const [reading, setReading] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const open = (data ?? []).filter(({ id, stays }) => stays || !closed.includes(id));
  // What is still true comes before what is only news.
  const shown = [...open.filter(({ stays }) => stays), ...open.filter(({ stays }) => !stays)];
  const [first] = shown;
  if (!first) return null;

  function close({ id }: Notice): void {
    const next = [...closed.slice(-49), id];
    setClosed(next);
    try {
      window.localStorage.setItem(keyOf(userId), JSON.stringify(next));
    } catch {
      // Closed on this page, and simply back on the next.
    }
  }

  const fix = owner ? FIX[first.kind] : undefined;
  const Icon = first.stays ? AlertTriangle : Info;
  const alone = shown.length === 1;
  const length = first.title.length + first.message.length;
  return (
    <>
      <div
        role="status"
        className={`no-print flex items-start gap-md px-xxl py-sm text-small ${
          first.stays ? "bg-warning-soft text-warning" : "bg-info-soft text-info"
        }`}
      >
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-x-lg gap-y-xs tablet:flex-row">
          <p className="line-clamp-2 min-w-0 flex-1">
            <strong className="font-semibold">{sentence(first.title)}</strong> {first.message}
          </p>
          <div className="flex shrink-0 gap-lg empty:hidden">
            {fix ? (
              <Link href={fix.href} className={LINK}>
                {fix.label}
              </Link>
            ) : null}
            {!alone || length > FITS_PHONE ? (
              <button
                type="button"
                className={LINK + (alone && length <= FITS ? " tablet:hidden" : "")}
                onClick={() => setReading(true)}
              >
                {alone ? "Read" : "Read all " + String(shown.length)}
              </button>
            ) : null}
          </div>
        </div>
        {first.stays ? null : (
          <IconButton
            size="sm"
            label="Close this message"
            className="-my-xs text-current!"
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={() => close(first)}
          />
        )}
      </div>

      <Modal
        open={reading}
        title={alone ? first.title : "Messages"}
        onClose={() => setReading(false)}
      >
        <ul className="flex flex-col gap-xl">
          {shown.map((notice) => (
            <li key={notice.id} className="text-body">
              {alone ? null : <h3 className="mb-xs font-semibold text-ink">{notice.title}</h3>}
              <p className="wrap-anywhere whitespace-pre-line text-ink-secondary">
                {notice.message}
              </p>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

const LINK = "shrink-0 font-semibold underline underline-offset-2";

const sentence = (title: string): string => (/[.!?]$/.test(title) ? title : title + ".");
