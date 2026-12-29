"use client";

import { useAuth } from "@/lib/auth-context";
import { CrashScreen } from "@/features/support/crash-screen";

/** The menu and the header themselves, or a page in front of signing in. */
export default function OuterError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { user } = useAuth();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-xl">
      <CrashScreen
        error={error}
        onRetry={retry}
        phone={user?.phone ?? ""}
        labId={user?.activeTenant?.tenantCode}
      />
    </main>
  );
}
