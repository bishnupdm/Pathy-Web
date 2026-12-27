import type { Metadata } from "next";

import { Agreements } from "@/features/owner/agreements";
import { OwnerPage } from "@/features/owner/owner-page";

export const metadata: Metadata = { title: "Agreements" };

export default function AgreementsPage() {
  return (
    <OwnerPage
      title="Agreements"
      description="What your laboratory has agreed to with us, and who accepted it."
    >
      <Agreements />
    </OwnerPage>
  );
}
