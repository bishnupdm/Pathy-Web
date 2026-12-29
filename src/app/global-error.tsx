"use client";

import { CrashScreen } from "@/features/support/crash-screen";

import "./globals.css";

/**
 * Everything, down to who is signed in. It stands in for the root layout, so it
 * brings its own document and styles, and knows nobody's number.
 */
export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">
        <title>Pramalis</title>
        <main className="flex min-h-dvh items-center justify-center bg-canvas p-xl">
          <CrashScreen error={error} onRetry={retry} />
        </main>
      </body>
    </html>
  );
}
