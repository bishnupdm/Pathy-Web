"use client";

import type { ReactNode } from "react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";

/**
 * A page that belongs to the account's owner: the plan, the agreements, the way
 * out. Ownership is not a permission, so nobody can be given these, and the
 * server refuses anybody else. `children` is not drawn for them, so it asks
 * nothing on their behalf.
 */
export function OwnerPage({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const owner = useAuth().user?.activeTenant?.isOwner === true;
  return (
    <div className="flex flex-col gap-xl">
      <PageHeader title={title} description={description} action={owner ? action : null} />
      {owner ? (
        children
      ) : (
        <Alert tone="info" title="Only the account owner can see this">
          Ask the person who owns this laboratory&apos;s account.
        </Alert>
      )}
    </div>
  );
}
