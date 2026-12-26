import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

/** The dashboard's own shape while it loads, so nothing jumps on arrival. */
export function DashboardSkeleton() {
  return (
    <SkeletonRegion label="Loading the dashboard" className="flex flex-col gap-xl">
      <div className="flex flex-col gap-sm border-b border-border pb-lg">
        <Skeleton className="h-7 w-[160px]" />
        <Skeleton className="h-4 w-[240px]" />
      </div>

      <div className="grid grid-cols-2 gap-sm tablet:gap-lg desktop:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-sm rounded-xl border border-border bg-surface px-xl py-lg"
          >
            <Skeleton className="h-4 w-[80px]" />
            <Skeleton className="h-7 w-[120px]" />
            <Skeleton className="h-3 w-[96px] max-w-full" />
          </div>
        ))}
      </div>

      <div className="grid gap-lg desktop:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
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
