import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "exit" | "whatsapp";
export type ButtonSize = "sm" | "md" | "lg";

/**
 * Buttons — docs/DESIGN.md §19.
 *
 * Moderate radius, never marketing-style pills (§11). The default height is
 * the 40px desktop control token, which clears the 44px touch target once
 * padding is counted on coarse pointers (§21, §57).
 *
 * `destructive` darkens its fill on hover rather than dimming the whole
 * button. The previous `opacity-90` faded the label along with the
 * background, which is the wrong thing to do to the one action a user most
 * needs to read (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #11).
 */
const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-primary bg-button-gradient text-surface hover:bg-primary-hover active:bg-primary-pressed",
  secondary: "border border-border-strong bg-surface text-ink hover:bg-surface-subtle",
  ghost: "text-ink-secondary hover:bg-surface-subtle hover:text-ink",
  destructive: "bg-error text-surface hover:bg-error/90 active:bg-error/80",
  /** Signing out: a soft red, because it is a way out and destroys nothing. */
  exit:
    "bg-error bg-exit-gradient text-surface hover:bg-[color-mix(in_srgb,var(--color-error),black_12%)] " +
    "active:bg-[color-mix(in_srgb,var(--color-error),black_24%)]",
  /** Opens WhatsApp. Its colour is how people find it. */
  whatsapp:
    "bg-whatsapp text-surface hover:bg-[color-mix(in_srgb,var(--color-whatsapp),black_12%)] " +
    "active:bg-[color-mix(in_srgb,var(--color-whatsapp),black_24%)]",
};

/**
 * `sm` is for row actions and toolbars, `lg` for a page's primary action and
 * for coarse pointers. `md` is the control token and the default.
 */
const SIZES: Record<ButtonSize, string> = {
  sm: "h-[32px] px-md text-small",
  md: "h-(--control-height-desktop) px-lg text-button",
  lg: "h-(--control-height-mobile) px-xl text-button",
};

/** Shared with `LinkButton`, so the two cannot come to look different. */
export const buttonLook = (variant: ButtonVariant = "secondary", size: ButtonSize = "md"): string =>
  `inline-flex items-center justify-center gap-sm rounded-md ` +
  `whitespace-nowrap transition-colors duration-fast ` +
  `disabled:cursor-not-allowed disabled:opacity-50 ` +
  `${SIZES[size]} ${VARIANTS[variant]}`;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * In flight. Disables the button and swaps the label, replacing the
   * `{saving ? "Saving…" : "Save"}` spelled out in eleven screens.
   *
   * Disabling is the point, not the wording: it is what stops the same order
   * being placed twice (docs/DESIGN.md §80).
   */
  loading?: boolean;
  /** Shown instead of `children` while `loading`. */
  loadingLabel?: string;
  /** A 16px icon before the label. Decorative — give the button a real label. */
  icon?: ReactNode;
  /**
   * React 19 passes `ref` as an ordinary prop to a function component, so no
   * `forwardRef` is needed — but it is not part of `ButtonHTMLAttributes`,
   * so it has to be declared. `ConfirmDialog` needs it to open focus on
   * Cancel rather than on the irreversible action.
   */
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  loadingLabel,
  icon,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled ?? loading}
      // Announces the wait to a screen reader, which the swapped label alone
      // does not reliably do once focus is already on the button.
      aria-busy={loading || undefined}
      className={`${buttonLook(variant, size)} ${className}`}
    >
      {loading ? <Spinner /> : icon}
      {loading ? (loadingLabel ?? children) : children}
    </button>
  );
}

/**
 * The in-button spinner — docs/DESIGN.md §47.
 *
 * `currentColor` so it works on every variant without a second token, and
 * `aria-hidden` because `aria-busy` on the button already carries the
 * meaning. The animation is suppressed globally under
 * `prefers-reduced-motion`.
 */
export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className={`shrink-0 animate-spin ${className}`}
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path
        d="M14.5 8A6.5 6.5 0 0 0 8 1.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
