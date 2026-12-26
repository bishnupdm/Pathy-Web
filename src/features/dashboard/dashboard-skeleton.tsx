import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

/** The dashboard's own shape while it loads, so nothing jumps on arrival. */
export function DashboardSkeleton() {
  return (
    <SkeletonRegion label="Loading the dashboard" className="flex flex-col gap-xl">
      <div className="flex flex-col gap-sm border-b border-border pb-lg">
        <Skeleton className="h-7 w-[160px]" />
        <Skeleton className="h-4 w-[240px]" />
        <Skeleton className="h-4 w-[200px]" />
      </div>

      <div className="grid grid-cols-2 gap-xl rounded-xl border border-border bg-surface p-xl tablet:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex flex-col gap-sm">
            <Skeleton className="size-10" />
            <Skeleton className="h-7 w-[56px]" />
            <Skeleton className="h-3 w-[96px] max-w-full" />
          </div>
        ))}
      </div>

      <div className="grid gap-lg desktop:grid-cols-2">
        {Array.from({ length: 2 }, (_, panel) => (
          <div key={panel} className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="border-b border-border bg-card-header px-xl py-md">
              <Skeleton className="h-5 w-[200px]" />
            </div>
            <div className="flex flex-col gap-lg p-xl">
              {Array.from({ length: 4 }, (_, row) => (
                <Skeleton key={row} className="h-8" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
