"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { useApi } from "@/lib/use-api";
import { appConfig } from "@/config/app";
import { BrandLockup } from "@/components/shell/brand-lockup";
import { legalHref, legalName } from "./legal";
import type { LegalDocument } from "./legal";

const ACROSS = "mx-auto flex w-full max-w-[1200px] flex-wrap items-center px-xl";
const LINK = "underline-offset-2 hover:underline";

/** A page anybody may read: prices, and what a laboratory agrees to. */
export function PublicFrame({ children }: { children: ReactNode }) {
  // Only what has been published, so no link opens on nothing.
  const { data: published = [] } = useApi<LegalDocument[]>("/api/v1/legal", { freshFor: 60_000 });
  return (
    <div className="sign-in-palette flex min-h-dvh flex-col bg-canvas">
      <header className="bg-sidebar-gradient text-sidebar-ink">
        <div className={`${ACROSS} justify-between gap-md py-md`}>
          <BrandLockup wordmark />
          <nav aria-label="Site" className="flex gap-xl text-body font-medium">
            <Link href="/pricing" className={LINK}>
              Prices
            </Link>
            <Link href="/login" className={LINK}>
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-xl py-huge">{children}</main>
      <footer className="border-t border-border bg-surface">
        <div className={`${ACROSS} gap-x-xl gap-y-sm py-lg text-small text-ink-secondary`}>
          <span>
            &copy; {new Date().getFullYear()} {appConfig.name}
          </span>
          {published.map(({ id, kind }) => (
            <Link key={id} href={legalHref(kind)} className={LINK}>
              {legalName(kind)}
            </Link>
          ))}
        </div>
      </footer>
    </div>
  );
}
