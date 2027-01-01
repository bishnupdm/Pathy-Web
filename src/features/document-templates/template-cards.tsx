"use client";

import { useRef } from "react";
import Link from "next/link";
import { FileText, HandCoins, Receipt } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import { buttonLook } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonRegion, Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "./no-access";
import { templateHref } from "./routes";
import { SampleSheet, useSheetFit } from "./sample-sheet";
import { DOCUMENT_LABELS, DOCUMENT_TYPES } from "./types";
import type { DocumentType } from "./types";
import type { Preview } from "./use-workspace";

const ICONS: Record<DocumentType, LucideIcon> = {
  REPORT: FileText,
  INVOICE: Receipt,
  RECEIPT: HandCoins,
};

/**
 * Settings → Document templates: which of the three to change
 * (docs/UI_IMPLEMENTATION_PLAN.md §BP).
 *
 * Each card shows the laboratory's own document, drawn on the sample patient by the
 * same component as the real one. With several branches that is the whole
 * laboratory's design; a branch is chosen in the editor.
 */
export function TemplateCards() {
  const { can } = useAuth();
  if (!can("tenant:read")) return <NoAccess />;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Document templates"
        description="Choose how your reports, bills and receipts look."
      />
      <ul className="grid grid-cols-1 gap-lg tablet:grid-cols-2 desktop:grid-cols-3 desktop:gap-xl">
        {DOCUMENT_TYPES.map((type) => (
          <li key={type}>
            <TemplateCard type={type} verb={can("tenant:manage") ? "Configure" : "View"} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The whole card is the link. The layer over the picture is only for a pointer or the
 * keyboard: a phone has no hover, so the same words are always under the picture.
 */
function TemplateCard({ type, verb }: { type: DocumentType; verb: "Configure" | "View" }) {
  const { label } = DOCUMENT_LABELS[type];
  const Icon = ICONS[type];

  return (
    <Link
      href={templateHref(type)}
      aria-label={`${verb} ${label.toLowerCase()}`}
      className={
        "group block overflow-hidden rounded-xl border border-border bg-surface " +
        "transition-[border-color,box-shadow] duration-fast hover:border-primary hover:shadow-card " +
        "focus-visible:border-primary"
      }
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-canvas [contain:content] tablet:aspect-[4/5]">
        {/* Not for reading: its headings and its made-up patient are not this page's. */}
        <div aria-hidden="true" inert className="px-lg pt-lg">
          <Picture type={type} icon={Icon} />
        </div>

        <div
          aria-hidden="true"
          className={
            "absolute inset-0 flex flex-col items-center justify-center gap-md bg-primary/15 " +
            "opacity-0 transition-opacity duration-fast " +
            "group-hover:opacity-100 group-focus-visible:opacity-100"
          }
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-surface text-primary shadow-card">
            <Icon className="size-6" />
          </span>
          <span className={buttonLook("primary")}>{verb}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-md border-t border-border px-lg py-md">
        <span className="text-card-title text-ink">{label}</span>
        <span className={buttonLook("secondary", "sm")}>{verb}</span>
      </div>
    </Link>
  );
}

/** The document at the width of the card. The card cuts it off below. */
function Picture({ type, icon: Icon }: { type: DocumentType; icon: LucideIcon }) {
  const tray = useRef<HTMLDivElement>(null);
  const { data, loading } = useApi<Preview>(`/api/v1/document-templates/${type}/preview`);
  const scale = useSheetFit(tray, data?.chrome.page.size ?? "A4", 0);

  return (
    <div ref={tray}>
      {data ? (
        <SampleSheet
          documentType={type}
          chrome={data.chrome}
          document={data.document}
          scale={scale}
        />
      ) : loading ? (
        <SkeletonRegion label={`Loading the ${DOCUMENT_LABELS[type].label.toLowerCase()}`}>
          <Skeleton className="aspect-[4/5] w-full" />
        </SkeletonRegion>
      ) : (
        // Without its picture the card still leads to the editor, which says what is wrong.
        <Icon className="mx-auto mt-xxxl size-12 text-ink-disabled" />
      )}
    </div>
  );
}
