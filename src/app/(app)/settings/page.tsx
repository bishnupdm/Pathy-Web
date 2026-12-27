"use client";

import Link from "next/link";
import {
  Building,
  Building2,
  CreditCard,
  FileCheck2,
  FolderDown,
  History,
  ShieldCheck,
  Stamp,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/data-table";

/**
 * Administration landing — docs/DESIGN.md §14.
 *
 * `/settings` had no page. Its four children existed and were linked from
 * the rail, but the parent route itself returned a 404 — reachable by
 * trimming a URL, by a stale bookmark, or by anyone who assumed a section
 * with four pages has a front door
 * (docs/UI_IMPLEMENTATION_PLAN.md §F.28).
 *
 * Each card is filtered by the permission its screen requires, so a user
 * sees their administration rather than a grid of refusals. The permissions
 * are the same codes the rail uses; this introduces none of its own.
 */
interface Section {
  href: string;
  label: string;
  description: string;
  /** `owner` is not a permission: the account's one owner, and nobody else. */
  permission: string;
  icon: LucideIcon;
}

const SECTIONS: readonly Section[] = [
  // The laboratory itself, first: it is the only entry here that reads
  // rather than writes, and the one the other four are each a form for part
  // of. Reached from the user menu beside **My account** as well — the
  // menu is where somebody looks for an account, and this grid is where
  // somebody looks for a setting.
  {
    href: "/settings/account",
    label: "Lab account",
    description:
      "This laboratory as its documents name it — registered name, registration number, " +
      "contact details, locations and how many people work in it.",
    permission: "tenant:read",
    icon: Building2,
  },
  {
    href: "/settings/members",
    label: "Members",
    description:
      "Who works in this laboratory, the role each holds and the branches they may act in.",
    permission: "user:read",
    icon: UsersRound,
  },
  {
    href: "/settings/roles",
    label: "Roles",
    description: "What each role is permitted to do. Permissions are replaced as a whole set.",
    permission: "role:read",
    icon: ShieldCheck,
  },
  {
    href: "/settings/branches",
    label: "Branches",
    description:
      "Locations this laboratory operates. Retiring one withdraws it from every member's access.",
    permission: "branch:read",
    icon: Building,
  },
  {
    href: "/settings/document-templates",
    label: "Document templates",
    description:
      "What the laboratory's paper looks like — branding, headers, footers and signatories, " +
      "for reports, bills and receipts.",
    permission: "tenant:read",
    icon: Stamp,
  },
  {
    href: "/settings/activity",
    label: "Activity log",
    description: "Who changed what, and when, including every sign-in.",
    permission: "audit:read",
    icon: History,
  },
  {
    href: "/settings/plan",
    label: "Plan and payments",
    description: "What you pay for, what is waiting to be paid, and your invoices.",
    permission: "owner",
    icon: CreditCard,
  },
  {
    href: "/settings/agreements",
    label: "Agreements",
    description: "The terms, the privacy notice and the data agreement, and who accepted them.",
    permission: "owner",
    icon: FileCheck2,
  },
  {
    href: "/settings/your-data",
    label: "Your data",
    description: "Download everything this laboratory has, or close it.",
    permission: "owner",
    icon: FolderDown,
  },
];

export default function SettingsPage() {
  const { can, user } = useAuth();
  const sections = SECTIONS.filter(({ permission }) =>
    permission === "owner" ? user?.activeTenant?.isOwner === true : can(permission),
  );

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Administration"
        description="Who works here, what they may do, and what leaves the building with their name on it."
      />

      {sections.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-xxl py-huge">
          <EmptyState
            title="You do not have access to any administration screen."
            description="An administrator can grant it."
          />
        </div>
      ) : (
        <div className="grid gap-lg tablet:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <Link
                key={section.href}
                href={section.href}
                className="flex gap-lg rounded-xl border border-border bg-surface px-xl py-lg transition-colors duration-fast hover:border-border-strong hover:bg-surface-subtle"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-card-title text-ink">{section.label}</span>
                  <span className="mt-xs block text-small text-ink-secondary">
                    {section.description}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
