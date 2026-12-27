import { Suspense } from "react";
import type { Metadata } from "next";

import { LEGAL, LEGAL_PATHS } from "@/features/public/legal";
import type { LegalPath } from "@/features/public/legal";
import { LegalPage } from "@/features/public/legal-page";

/** Any other address is not found. */
export const dynamicParams = false;
export const generateStaticParams = () => LEGAL_PATHS.map((kind) => ({ kind }));

export async function generateMetadata({ params }: PageProps<"/legal/[kind]">): Promise<Metadata> {
  const { kind } = await params;
  return { title: LEGAL[kind as LegalPath].name, robots: { index: true, follow: true } };
}

export default async function Page({ params }: PageProps<"/legal/[kind]">) {
  const { kind } = await params;
  return (
    <Suspense>
      <LegalPage path={kind as LegalPath} />
    </Suspense>
  );
}
