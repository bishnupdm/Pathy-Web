"use client";

import { useAuth } from "@/lib/auth-context";
import { CrashScreen } from "@/features/support/crash-screen";

/** One screen stopped working. The menu and the header around it still do. */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { user } = useAuth();
  return (
    <CrashScreen
      error={error}
      onRetry={retry}
      phone={user?.phone ?? ""}
      labId={user?.activeTenant?.tenantCode}
    />
  );
}
