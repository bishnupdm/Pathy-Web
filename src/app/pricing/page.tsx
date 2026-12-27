import type { Metadata } from "next";

import { Prices } from "@/features/public/prices";

export const metadata: Metadata = {
  title: "Plans and prices",
  description: "What it costs to run your laboratory's registration, results, reports and bills.",
  robots: { index: true, follow: true },
};

export default function PricingPage() {
  return <Prices />;
}
