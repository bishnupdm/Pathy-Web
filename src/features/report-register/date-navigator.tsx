"use client";

import { useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { todayIso } from "@/lib/format";
import { FilterBox, FilterDate } from "@/components/ui/filter-card";
import { IconButton } from "@/components/ui/icon-button";
import { Select } from "@/components/ui/select";

/**
 * The window a register is reading: `‹ Today ›`.
 *
 * It says the day in words, and pressing the words offers the usual choices.
 * It used to be a bare date field with a calendar icon of its own beside a
 * second calendar menu, and read as four controls with no telling which to
 * press. The From and To boxes appear only for "Choose dates…", as on bills.
 *
 * ## Why a window rather than a date
 *
 * One day is right for most of what this screen is opened for, and wrong for
 * _what is still outstanding from this week_. So the same control widens to a
 * range, and the arrows step by whatever length is on screen.
 *
 * ## The dates are the operator's, not the server's
 *
 * `todayIso()` is local calendar parts, never `toISOString()`: at 22:00 in
 * Mumbai the latter returns tomorrow, and a branch's evening work would
 * vanish from "today". The server takes these as parameters precisely
 * because it cannot know the reader's timezone.
 */

interface Window {
  from: string;
  to: string;
}

const CUSTOM = "custom";
/** The window on screen, when it is none of the usual ones. */
const SHOWN = "shown";

function presets(today: string): readonly (Window & { value: string; label: string })[] {
  const yesterday = shift(today, -1);
  return [
    { value: "today", label: "Today", from: today, to: today },
    { value: "yesterday", label: "Yesterday", from: yesterday, to: yesterday },
    { value: "7d", label: "Last 7 days", from: shift(today, -6), to: today },
    { value: "30d", label: "Last 30 days", from: shift(today, -29), to: today },
    { value: "month", label: "This month", from: `${today.slice(0, 8)}01`, to: today },
  ];
}

/** `Thu 24 Dec`, or `20 Dec – 24 Dec`; the year only when it is not this one. */
function inWords({ from, to }: Window, today: string): string {
  const year = from.slice(0, 4) === today.slice(0, 4) && to.slice(0, 4) === today.slice(0, 4);
  const say = (date: string) => {
    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
      weekday: from === to ? "short" : undefined,
      day: "numeric",
      month: "short",
      year: year ? undefined : "numeric",
    });
  };
  return from === to ? say(from) : `${say(from)} – ${say(to)}`;
}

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
}: Window & { onChange: (window: Window) => void }) {
  const id = useId();
  const [choosing, setChoosing] = useState(false);

  const today = todayIso();
  const single = from === to;
  const span = Math.max(1, daysBetween(from, to) + 1);
  const usual = presets(today);
  const preset = usual.find((option) => option.from === from && option.to === to);

  /** A range steps by its own length, so a week walks back a week at a time. */
  function step(days: number): void {
    setChoosing(false);
    onChange({ from: shift(from, days), to: shift(to, days) });
  }

  return (
    <>
      <FilterBox
        id={id}
        label="Date"
        active={!single || from !== today}
        className="flex-none max-sm:w-full"
      >
        <div className="flex h-full items-center px-xs">
          <IconButton
            size="sm"
            label={single ? "Previous day" : "Previous period"}
            icon={<ChevronLeft aria-hidden="true" className="size-4" />}
            onClick={() => step(-span)}
          />
          <div className="h-full min-w-0 flex-1">
            <Select
              id={id}
              value={choosing ? CUSTOM : (preset?.value ?? SHOWN)}
              onChange={(event) => {
                const next = event.target.value;
                setChoosing(next === CUSTOM);
                const chosen = usual.find((option) => option.value === next);
                if (chosen) onChange({ from: chosen.from, to: chosen.to });
              }}
              className="h-full w-full bg-transparent px-sm text-body text-ink"
            >
              {preset || choosing ? null : (
                <option value={SHOWN}>{inWords({ from, to }, today)}</option>
              )}
              {usual.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              <option value={CUSTOM}>Choose dates…</option>
            </Select>
          </div>
          <IconButton
            size="sm"
            label={single ? "Next day" : "Next period"}
            icon={<ChevronRight aria-hidden="true" className="size-4" />}
            // Nothing is registered in the future.
            disabled={to >= today}
            onClick={() => step(span)}
          />
        </div>
      </FilterBox>

      {choosing ? (
        <>
          <FilterDate
            label="From"
            value={from}
            max={today}
            onChange={(event) => {
              const next = event.target.value;
              // A single day moves whole, and a start past the end becomes
              // that day, rather than a window the server would turn round.
              if (next !== "") onChange({ from: next, to: single || next > to ? next : to });
            }}
          />
          <FilterDate
            label="To"
            value={to}
            min={from}
            max={today}
            onChange={(event) => {
              const next = event.target.value;
              if (next !== "") onChange({ from: next < from ? next : from, to: next });
            }}
          />
        </>
      ) : null}
    </>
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
