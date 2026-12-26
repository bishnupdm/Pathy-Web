import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import { AuthProvider } from "@/lib/auth-context";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { appConfig } from "@/config/app";

import "./globals.css";

/**
 * Inter is the single application typeface (docs/DESIGN.md §8). Do not
 * introduce a second family for application screens.
 */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: appConfig.name,
    template: `%s · ${appConfig.shortName}`,
  },
  description: appConfig.description,
  applicationName: appConfig.shortName,
  appleWebApp: {
    capable: true,
    title: appConfig.shortName,
    statusBarStyle: "default",
  },
  icons: {
    // Not `favicon.svg`: it wraps a picture, weighs 75 KB, and a browser offered
    // it takes it over every other size.
    icon: [{ url: "/favicon/favicon-48x48.png", type: "image/png", sizes: "48x48" }],
    shortcut: ["/favicon/favicon.ico"],
    apple: [{ url: "/favicon/apple-touch-icon.png", sizes: "180x180" }],
  },
  // Operational laboratory data must never be indexed.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // One of the three literals that cannot live in `globals.css` (DESIGN.md
  // §93). Must track `--color-theme-green`; the others are in `app/manifest.ts`.
  themeColor: "#173f3a",
  width: "device-width",
  initialScale: 1,
  // Never lock zoom: pinch-zoom is an accessibility requirement
  // (docs/DESIGN.md §57, WCAG 2.2 AA).
  maximumScale: 5,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below sets `data-theme` before React takes over the page.
    <html lang="en" className={`${inter.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
