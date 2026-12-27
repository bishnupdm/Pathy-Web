import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { buttonLook } from "./button";
import type { ButtonSize, ButtonVariant } from "./button";

/** Goes somewhere, and looks like a `Button`. */
export function LinkButton({
  variant,
  size,
  icon,
  className = "",
  children,
  ...props
}: ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}) {
  return (
    <Link {...props} className={`${buttonLook(variant, size)} ${className}`}>
      {icon}
      {children}
    </Link>
  );
}
