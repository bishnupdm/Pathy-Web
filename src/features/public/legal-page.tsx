"use client";

import { useSearchParams } from "next/navigation";

import { formatDay } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Answer } from "@/components/ui/answer";
import { LegalText } from "@/components/ui/legal-text";
import { Surface } from "@/components/ui/surface";
import { LEGAL } from "./legal";
import type { LegalDocument, LegalPath } from "./legal";
import { PublicFrame } from "./public-frame";

/** Its own first line is its title, where it has one. */
const TITLE = /^\s*# (.+)\n([\s\S]*)$/;

/** `?version=2` for the one somebody accepted. Without it, the one in force. */
export function LegalPage({ path }: { path: LegalPath }) {
  const version = useSearchParams().get("version") ?? undefined;
  const answer = useApi<LegalDocument & { body: string }>(`/api/v1/legal/${path}`, {
    query: { version },
  });
  return (
    <PublicFrame>
      <Answer of={answer} label="Loading">
        {({ body, version: number, publishedAt }) => {
          const [, title = LEGAL[path].name, rest = body] = TITLE.exec(body) ?? [];
          return (
            <Surface as="article" className="mx-auto max-w-[820px] px-xl py-xxl tablet:px-huge">
              <h1 className="text-page-title text-ink">{title}</h1>
              <p className="mt-xs mb-xl text-small text-ink-secondary">
                Version {number}, {formatDay(publishedAt)}
              </p>
              <LegalText source={rest} />
            </Surface>
          );
        }}
      </Answer>
    </PublicFrame>
  );
}
