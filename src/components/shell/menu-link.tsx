"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { useSettled } from "@/lib/connection";

/**
 * A menu entry, whose page is fetched ahead of time only once the page being
 * opened has its own data. The menu is twenty entries long, and on a slow
 * connection they would all be in the queue in front of it.
 */
export function MenuLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} prefetch={useSettled() ? undefined : false} />;
}
