import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { useId } from "react";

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

export function TextField({
  label,
  error,
  hint,
  required,
  className = "",
  ...props
}: { label: string; error?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {(id, describedBy) => (
        <input
          {...props}
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${CONTROL_BASE} ${controlBorder(Boolean(error))} ${className}`}
        />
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
  children: ReactNode;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {(id, describedBy) => (
        <select
          {...props}
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${CONTROL_BASE} ${controlBorder(Boolean(error))} ${className}`}
        >
          {children}
        </select>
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
