"use client";

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { formatDate, todayIso } from "@/lib/format";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";

/**
 * The window a register is reading — docs/DESIGN.md §67 for the wording.
 *
 * ## Why a window rather than a date
 *
 * The competing design is a single date with arrows either side, and it is
 * right for the ninety per cent of days somebody spends on today. It is
 * wrong for the other question this screen gets opened for — *what is
 * still outstanding from this week* — which a one-day view can only answer
 * by being clicked seven times, losing the count each time.
 *
 * So the arrows and the picker drive a **day**, and the `Go to` menu can
 * widen the same control to a range. A widened window says so in words
 * beside the picker rather than silently changing what the arrows mean.
 *
 * ## The dates are the operator's, not the server's
 *
 * `todayIso()` is local calendar parts, never `toISOString()`: at 22:00 in
 * Mumbai the latter returns tomorrow, and a branch's evening work would
 * vanish from "today". The server takes these as parameters precisely
 * because it cannot know the reader's timezone.
 */

/** `YYYY-MM-DD`, shifted by whole days, without crossing a timezone. */
function shift(date: string, days: number): string {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return date;

  const moved = new Date(year, month - 1, day + days);
  const mm = String(moved.getMonth() + 1).padStart(2, "0");
  const dd = String(moved.getDate()).padStart(2, "0");
  return `${String(moved.getFullYear())}-${mm}-${dd}`;
}

export function DateNavigator({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (window: { from: string; to: string }) => void;
}) {
  const single = from === to;
  const today = todayIso();

  return (
    <div className="flex flex-wrap items-center gap-sm">
      <div className="field-group flex items-center gap-xs rounded-md border border-border-strong bg-surface p-xs">
        <IconButton
          label={single ? "Previous day" : "Previous period"}
          icon={<ChevronLeft aria-hidden="true" className="size-4" />}
          onClick={() => {
            // A range steps by its own length, so `Last 7 days` walks back a
            // week at a time rather than sliding one day and overlapping six.
            const span = single ? 1 : Math.max(1, daysBetween(from, to) + 1);
            onChange({ from: shift(from, -span), to: shift(to, -span) });
          }}
        />

        <label className="flex items-center gap-sm px-xs">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          <span className="sr-only-label">Registered on</span>
          <input
            type="date"
            value={from}
            max={to}
            onChange={(event) => {
              const next = event.target.value;
              if (next === "") return;
              // Moving the start past the end collapses the window to that
              // day rather than inverting it — the server would swap them,
              // and a control that silently reorders what you typed is
              // harder to read than one that commits to a day.
              onChange({ from: next, to: single || next > to ? next : to });
            }}
            className="bg-transparent text-body text-ink outline-none"
            data-numeric
          />
        </label>

        {single ? null : (
          <label className="flex items-center gap-sm border-l border-border px-sm">
            <span className="text-caption text-ink-muted">to</span>
            <span className="sr-only-label">Registered up to</span>
            <input
              type="date"
              value={to}
              min={from}
              onChange={(event) => {
                const next = event.target.value;
                if (next === "") return;
                // An end before the start collapses to that day rather than
                // inverting the window, for the reason the start gives.
                onChange({ from: next < from ? next : from, to: next });
              }}
              className="bg-transparent text-body text-ink outline-none"
              data-numeric
            />
          </label>
        )}

        <IconButton
          label={single ? "Next day" : "Next period"}
          icon={<ChevronRight aria-hidden="true" className="size-4" />}
          disabled={!single && to >= today}
          onClick={() => {
            const span = single ? 1 : Math.max(1, daysBetween(from, to) + 1);
            onChange({ from: shift(from, span), to: shift(to, span) });
          }}
        />
      </div>

      <Menu
        label="Go to a date range"
        trigger={
          <>
            Go to
            <ChevronDown aria-hidden="true" className="size-4" />
          </>
        }
      >
        <MenuLabel>One day</MenuLabel>
        <MenuItem onSelect={() => onChange({ from: today, to: today })}>Today</MenuItem>
        <MenuItem
          onSelect={() => {
            const yesterday = shift(today, -1);
            onChange({ from: yesterday, to: yesterday });
          }}
        >
          Yesterday
        </MenuItem>

        <MenuSeparator />

        <MenuLabel>A range</MenuLabel>
        <MenuItem onSelect={() => onChange({ from: shift(today, -6), to: today })}>
          Last 7 days
        </MenuItem>
        <MenuItem onSelect={() => onChange({ from: shift(today, -29), to: today })}>
          Last 30 days
        </MenuItem>
        <MenuItem onSelect={() => onChange({ from: `${today.slice(0, 8)}01`, to: today })}>
          This month
        </MenuItem>
      </Menu>

      {/* A widened window is stated. The arrows then step by its length, and
          somebody reading a figure needs to know it covers more than a day. */}
      {single ? null : (
        <span className="text-small text-ink-secondary">
          {formatDate(from)} – {formatDate(to)}
        </span>
      )}
    </div>
  );
}

/** Whole days between two `YYYY-MM-DD` dates, from calendar parts. */
function daysBetween(from: string, to: string): number {
  const parse = (value: string) => {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return year === undefined || month === undefined || day === undefined
      ? null
      : new Date(year, month - 1, day);
  };

  const start = parse(from);
  const end = parse(to);
  if (start === null || end === null) return 0;

  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}
