import { formatDateTime } from "@/lib/format";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { Drawer } from "@/components/ui/drawer";
import { describeAction, detailsOf, deviceOf } from "./describe";
import type { ActivityEntry } from "./describe";

/** Everything the log kept about one thing somebody did. */
export function EntryDrawer({ entry, onClose }: { entry: ActivityEntry; onClose: () => void }) {
  const details = detailsOf(entry);

  return (
    <Drawer
      open
      title={describeAction(entry)}
      description={entry.entity === "account" ? undefined : (entry.entityLabel ?? undefined)}
      onClose={onClose}
    >
      <div className="flex flex-col gap-xl">
        <DescriptionList columns={2}>
          <Fact label="Who">{entry.actorName}</Fact>
          <Fact label="When">{formatDateTime(entry.createdAt)}</Fact>
          <Fact label="Device">{deviceOf(entry.userAgent)}</Fact>
          <Fact label="IP address">{entry.ipAddress ?? undefined}</Fact>
        </DescriptionList>

        <section aria-label="Details">
          <h3 className="mb-sm text-label text-ink">Details</h3>
          {details.length === 0 ? (
            <p className="text-small text-ink-muted">Nothing more was recorded.</p>
          ) : (
            <dl className="divide-y divide-border rounded-md border border-border">
              {details.map(({ label, from, to }) => (
                <div key={label} className="px-lg py-md">
                  <dt className="text-caption text-ink-muted">{label}</dt>
                  <dd className="mt-xs text-small wrap-anywhere text-ink">
                    {from === null ? null : (
                      <>
                        <span className="text-ink-muted line-through">{from}</span>
                        <span aria-hidden="true"> → </span>
                        <span className="sr-only-label"> changed to </span>
                      </>
                    )}
                    {to}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>
    </Drawer>
  );
}
