import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The way back to a list, on a page whose own heading already names it. */
export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-xs text-small text-ink-secondary hover:text-ink hover:underline"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      {children}
    </Link>
  );
}
