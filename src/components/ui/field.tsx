"use client";

import { Eye, EyeOff } from "lucide-react";
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { useId, useState } from "react";
import { Select } from "./select";
import type { SelectProps } from "./select";

/**
 * Form fields — docs/DESIGN.md §20, §21.
 *
 * Labels sit above their control and are always present: placeholder-as-label
 * disappears the moment someone types, which is exactly when a form is being
 * checked. Errors are announced, not merely coloured (§57, §6).
 *
 * The control boundary is `border-strong`, which carries 3.45:1 against the
 * surface. That is a WCAG 1.4.11 requirement for a control's edge, not a
 * stylistic choice — see the note on the token in `app/globals.css`.
 */
interface FieldShellProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

function FieldShell({ label, error, hint, required, children }: FieldShellProps) {
  const id = useId();
  const messageId = (error ?? hint) ? `${id}-message` : undefined;

  return (
    <div className="flex flex-col gap-xs">
      <label htmlFor={id} className="text-label text-ink">
        {label}
        {required ? (
          <span className="text-error" aria-hidden="true">
            {" *"}
          </span>
        ) : null}
      </label>

      {children(id, messageId)}

      {error ? (
        <p id={messageId} role="alert" className="text-caption text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-caption text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The shared control surface.
 *
 * Height comes from the control token rather than an arbitrary `h-[40px]`,
 * so changing the token changes every control. Radius is `md` (8px), which
 * is the band docs/DESIGN.md §11 fixes for controls.
 */
export const CONTROL_BASE =
  "h-(--control-height-desktop) w-full rounded-md border bg-surface px-md text-body text-ink " +
  "transition-colors duration-fast " +
  "placeholder:text-ink-disabled " +
  "disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled";

/** Border colour for a control, by validity. */
export function controlBorder(invalid?: boolean): string {
  return invalid ? "border-error" : "border-border-strong hover:border-ink-muted";
}

/** A decorative glyph inside a control's leading edge. The label names it. */
function LeadingIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 flex w-(--control-height-desktop) items-center justify-center text-ink-muted [&_svg]:size-4"
    >
      {children}
    </span>
  );
}

export function TextField({
  label,
  error,
  hint,
  required,
  icon,
  className = "",
  ...props
}: {
  label: string;
  error?: string;
  hint?: string;
  /** A 16px glyph inside the leading edge. Decorative. */
  icon?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {(id, describedBy) => {
        const input = (
          <input
            {...props}
            id={id}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={`${CONTROL_BASE} ${icon ? "pl-huge" : ""} ${controlBorder(Boolean(error))} ${className}`}
          />
        );

        return icon ? (
          <div className="relative">
            {input}
            <LeadingIcon>{icon}</LeadingIcon>
          </div>
        ) : (
          input
        );
      }}
    </FieldShell>
  );
}

/**
 * A password, with a control that shows what was typed.
 *
 * The toggle names its next action and carries no `aria-pressed`: a changing
 * name and a pressed state together announce "Hide password, pressed", which
 * says the opposite of what is true. It is `type="button"` so it can never
 * submit the form it sits in.
 *
 * Caps Lock is reported while typing, because a masked field is the one place
 * nobody can see it. An error outranks it: one message sits under a field.
 */
export function PasswordField({
  label,
  error,
  hint,
  required,
  icon,
  onKeyUp,
  onBlur,
  className = "",
  ...props
}: { label: string; error?: string; hint?: string; icon?: ReactNode } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
>) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const action = visible ? "Hide password" : "Show password";

  return (
    <FieldShell
      label={label}
      error={error}
      hint={capsLock ? "Caps Lock is on." : hint}
      required={required}
    >
      {(id, describedBy) => (
        <div className="relative">
          <input
            {...props}
            id={id}
            onKeyUp={(event) => {
              setCapsLock(event.getModifierState("CapsLock"));
              onKeyUp?.(event);
            }}
            onBlur={(event) => {
              setCapsLock(false);
              onBlur?.(event);
            }}
            type={visible ? "text" : "password"}
            // Revealed, this is a text input: keep a phone from "correcting" it.
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={`${CONTROL_BASE} pr-section ${icon ? "pl-huge" : ""} ${controlBorder(Boolean(error))} ${className}`}
          />
          {icon ? <LeadingIcon>{icon}</LeadingIcon> : null}
          <button
            type="button"
            aria-label={action}
            title={action}
            onClick={() => setVisible((shown) => !shown)}
            className="absolute inset-y-0 right-0 flex w-(--control-min-touch-target) items-center justify-center rounded-md text-ink-muted transition-colors duration-fast hover:text-ink"
          >
            <Icon aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}
    </FieldShell>
  );
}

export function SelectField({
  label,
  error,
  hint,
  required,
  children,
  className = "",
  ...props
}: {
  label: string;
  error?: string;
  hint?: string;
} & Omit<SelectProps, "id" | "aria-label" | "aria-describedby" | "aria-invalid">) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {(id, describedBy) => (
        <Select
          {...props}
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${CONTROL_BASE} ${controlBorder(Boolean(error))} ${className}`}
        >
          {children}
        </Select>
      )}
    </FieldShell>
  );
}

/**
 * Multi-line prose — report interpretations, narrative template sections.
 *
 * Fixed height rather than auto-growing: these sit in a drawer alongside
 * other fields, and a control that resizes as it is typed into moves
 * everything below it (docs/DESIGN.md §20).
 */
export function TextAreaField({
  label,
  error,
  hint,
  required,
  rows = 4,
  className = "",
  ...props
}: {
  label: string;
  error?: string;
  hint?: string;
} & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {(id, describedBy) => (
        <textarea
          {...props}
          id={id}
          rows={rows}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={
            "w-full rounded-md border bg-surface px-md py-sm text-body text-ink " +
            "transition-colors duration-fast placeholder:text-ink-disabled " +
            `${controlBorder(Boolean(error))} ${className}`
          }
        />
      )}
    </FieldShell>
  );
}
