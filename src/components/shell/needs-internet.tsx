"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { useConnection } from "@/lib/connection";
import { EmptyState } from "@/components/ui/data-table";

/**
 * A page opened with no internet says so, and opens itself when it is back.
 *
 * Only a page being *opened*. One already on the screen when the connection
 * drops is left alone: somebody may be half way through a form on it.
 */
export function NeedsInternet({
  pathname,
  unconfirmed = false,
  children,
}: {
  pathname: string;
  /** The application opened, and then nobody answered about the session. */
  unconfirmed?: boolean;
  children: ReactNode;
}) {
  const online = useConnection() === "online";
  const [opened, setOpened] = useState({ pathname, waiting: !online });

  if (opened.pathname !== pathname) setOpened({ pathname, waiting: !online });
  else if (opened.waiting && online) setOpened({ pathname, waiting: false });
  else if (!opened.waiting && unconfirmed && !online) setOpened({ pathname, waiting: true });

  if (!opened.waiting) return children;
  return <NeedsInternetNotice />;
}

export function NeedsInternetNotice() {
  return (
    <EmptyState
      title="This page needs the internet"
      description="It opens by itself when the connection is back."
    />
  );
}
