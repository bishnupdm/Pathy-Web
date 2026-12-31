import { useApi } from "@/lib/use-api";
import { useAuth } from "@/lib/auth-context";
import type { Order, OrderItem } from "@/features/orders/types";

/**
 * The case's tests, for moving between their sheets. Empty without `order:read`, and
 * while they are not known. Asked again after every save, so the one just submitted
 * reads as done.
 */
export function useCaseTests(orderId: string): OrderItem[] {
  const { can } = useAuth();
  const { data } = useApi<Order>(can("order:read") ? `/api/v1/orders/${orderId}` : null);
  return data?.items.filter((item) => item.test !== null) ?? [];
}

/** The next one to do: on from `current`, then round from the first. */
export function nextTest(tests: readonly OrderItem[], current: string): OrderItem | null {
  const at = tests.findIndex((item) => item.id === current);
  return (
    [...tests.slice(at + 1), ...tests.slice(0, at + 1)].find(
      ({ id, status }) => id !== current && status !== "COMPLETED" && status !== "CANCELLED",
    ) ?? null
  );
}
