import type { ActiveTenant } from "@/lib/auth-context";
import { CopyButton } from "@/components/ui/copy-button";
import { SurfacePanel } from "@/components/ui/surface";

/**
 * What an administrator decides about you: your role and where you work.
 *
 * Facts, never fields. Access is granted, not claimed, and there is no
 * self-service route for any of it (docs/API.md §10). The role is a name and
 * confers nothing, so nothing here branches on it.
 */
export function AccessCard({ tenant }: { tenant: ActiveTenant | null }) {
  return (
    <SurfacePanel
      title="Your access"
      className="h-full"
      headClassName="min-h-[57px]"
      bodyClassName="px-xl py-lg"
    >
      {tenant === null ? (
        <p className="text-small text-ink-muted">No laboratory selected for this session.</p>
      ) : (
        <dl className="divide-y divide-border">
          <Row label="Role">{tenant.roles.map((role) => role.name).join(", ") || "—"}</Row>
          <Row label={tenant.branches.length === 1 ? "Branch" : "Branches"}>
            {tenant.branches.length === 0 ? (
              "None yet"
            ) : (
              <ul className="flex flex-col gap-xs">
                {tenant.branches.map((branch) => (
                  <li key={branch.id}>{branch.name}</li>
                ))}
              </ul>
            )}
          </Row>
          <Row label="Lab ID">
            <span className="inline-flex items-center gap-xs">
              <span className="font-mono">{tenant.tenantCode}</span>
              <CopyButton
                icon
                value={tenant.tenantCode}
                label="Copy Lab ID"
                copiedLabel="Lab ID copied"
                announcement="Lab ID copied to the clipboard."
              />
            </span>
          </Row>
        </dl>
      )}
      <p className="mt-lg text-caption text-ink-muted">
        Your role, your branches and your password are changed by an administrator.
      </p>
    </SurfacePanel>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-lg py-md first:pt-0">
      <dt className="shrink-0 text-small text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-right text-body wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}
