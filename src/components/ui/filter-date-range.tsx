"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";

import { todayIso } from "@/lib/format";
import { FilterDate, FilterSelect } from "./filter-card";

interface DateRange {
  /** `YYYY-MM-DD`, or empty for unbounded. */
  from: string;
  to: string;
}

type Preset = "today" | "7d" | "30d" | "month" | "last-month" | "any" | "custom";

const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Past 7 days" },
  { value: "30d", label: "Past 30 days" },
  { value: "month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "any", label: "All time" },
  { value: "custom", label: "Custom" },
];

/** That many days before today, in the reader's own calendar. */
export function daysAgo(days: number): string {
  const [, , day = 1] = todayIso().split("-").map(Number);
  return dateOf(0, day - days);
}

/** A day of the month so many months from this one. Day 0 is the last day of
 * the month before it. */
function dateOf(months: number, day: number): string {
  const [year = 0, month = 1] = todayIso().split("-").map(Number);
  const date = new Date(year, month - 1 + months, day);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${mm}-${dd}`;
}

function rangeOf(preset: Exclude<Preset, "custom">): DateRange {
  const to = todayIso();
  if (preset === "any") return { from: "", to: "" };
  if (preset === "today") return { from: to, to };
  if (preset === "month") return { from: dateOf(0, 1), to };
  if (preset === "last-month") return { from: dateOf(-1, 1), to: dateOf(0, 0) };
  return { from: daysAgo(preset === "7d" ? 6 : 29), to };
}

/** Which preset, if any, the current bounds happen to match. */
function presetOf({ from, to }: DateRange, months: boolean): Preset {
  if (from === "" && to === "") return "any";
  const last = rangeOf("last-month");
  if (months && from === last.from && to === last.to) return "last-month";
  if (to !== todayIso()) return "custom";
  if (from === to) return "today";
  if (from === daysAgo(6)) return "7d";
  if (from === daysAgo(29)) return "30d";
  if (months && from === dateOf(0, 1)) return "month";
  return "custom";
}

/**
 * A window of dates in a `FilterCard`: the usual choices, and From and To
 * boxes only for "Custom".
 *
 * Whether Custom was chosen is remembered here, because until a date moves
 * there is nothing to put on the URL. Give it a new `key` to forget that.
 */
export function FilterDateRange({
  label,
  from,
  to,
  active,
  months = false,
  onChange,
}: DateRange & {
  label: string;
  /** Whether it differs from what the list opens on. */
  active: boolean;
  /** Also offers this month and last month, for a page about money. */
  months?: boolean;
  onChange: (change: Partial<DateRange>) => void;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const preset = customOpen ? "custom" : presetOf({ from, to }, months);

  /** Stay open while a date is edited, even through one matching a preset. */
  function edit(change: Partial<DateRange>): void {
    setCustomOpen(true);
    onChange(change);
  }

  return (
    <>
      <FilterSelect
        label={label}
        icon={<CalendarDays className="size-3.5" />}
        active={active}
        value={preset}
        onChange={(event) => {
          const next = event.target.value as Preset;
          setCustomOpen(next === "custom");
          if (next !== "custom") onChange(rangeOf(next));
        }}
      >
        {PRESETS.filter((option) => months || !option.value.endsWith("month")).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FilterSelect>

      {preset === "custom" ? (
        <>
          <FilterDate
            label="From"
            value={from}
            max={to === "" ? undefined : to}
            onChange={(event) => edit({ from: event.target.value })}
          />
          <FilterDate
            label="To"
            value={to}
            min={from === "" ? undefined : from}
            onChange={(event) => edit({ to: event.target.value })}
          />
        </>
      ) : null}
    </>
  );
}
