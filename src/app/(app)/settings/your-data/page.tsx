import type { Metadata } from "next";

import { OwnerPage } from "@/features/owner/owner-page";
import { YourData } from "@/features/owner/your-data";

export const metadata: Metadata = { title: "Your data" };

export default function YourDataPage() {
  return (
    <OwnerPage title="Your data" description="Take a copy of everything, or close the laboratory.">
      <YourData />
    </OwnerPage>
  );
}
