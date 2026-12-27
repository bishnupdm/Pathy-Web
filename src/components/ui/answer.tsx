import type { ReactNode } from "react";

import { ApiError } from "@/lib/api-client";
import type { ApiAnswer } from "@/lib/use-api";
import { Alert } from "./alert";
import { Button } from "./button";
import { Skeleton, SkeletonRegion } from "./skeleton";

/** One answer from the server: on its way, refused, or here. */
export function Answer<T>({
  of: answer,
  label,
  children,
}: {
  of: ApiAnswer<T>;
  /** What is being waited for, for somebody who cannot see the blocks. */
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (answer.data !== undefined) return children(answer.data);
  if (answer.error) {
    return (
      <Alert
        tone="error"
        title="This could not be loaded"
        action={
          <Button size="sm" onClick={answer.reload}>
            Try again
          </Button>
        }
      >
        {answer.error instanceof ApiError
          ? answer.error.message
          : "Could not reach the server. Try again."}
      </Alert>
    );
  }
  return (
    <SkeletonRegion label={label}>
      <div className="flex flex-col gap-xl">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </SkeletonRegion>
  );
}
