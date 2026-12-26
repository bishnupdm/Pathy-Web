"use client";

/** On or off, saved as it is pressed. The label is the caller's to show. */
export function Switch({
  checked,
  onChange,
  disabled = false,
  labelledBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The id of the element naming it. */
  labelledBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-pill transition-colors " +
        "duration-fast disabled:cursor-not-allowed disabled:opacity-50 " +
        (checked ? "bg-primary" : "bg-border-strong")
      }
    >
      <span
        aria-hidden="true"
        className={
          "size-4 rounded-full bg-surface transition-transform duration-fast " +
          (checked ? "translate-x-5" : "translate-x-1")
        }
      />
    </button>
  );
}
