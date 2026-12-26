"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { usePart } from "@/lib/use-part";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StickyBar } from "@/components/ui/sticky-bar";
import { PermissionPicker } from "@/features/administration/permission-picker";
import type { Member } from "@/features/administration/types";

/**
 * Configure what one member may do — docs/UI_IMPLEMENTATION_PLAN.md §AW.
 *
 * `PUT /members/:membershipId/permissions` replaces the whole set, so the
 * page is one draft with one Save. The server refuses the account owner and
 * your own membership; both are told why rather than shown controls.
 */
export default function MemberAccessPage() {
  const { membershipId } = useParams<{ membershipId: string }>();
  const { can, user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const allowed = can("user:manage") && can("user:read");

  const [part, reload] = usePart<Member>(allowed ? `/api/v1/members/${membershipId}` : null);
  /** Null until something is ticked, so what is stored is what is shown. */
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!allowed) {
    return (
      <Alert tone="info" title="No access to member permissions">
        You do not have permission to change what members may do. An administrator can grant it.
      </Alert>
    );
  }

  const back = <BackLink href="/settings/members">Members</BackLink>;

  if (part.state !== "ready") {
    return (
      <div className="flex flex-col gap-lg">
        {back}
        {part.state === "failed" ? (
          <Alert
            tone="error"
            title="Could not load this member"
            action={
              <Button type="button" size="sm" onClick={reload}>
                Try again
              </Button>
            }
          >
            Nothing has been changed.
          </Alert>
        ) : (
          <DetailSkeleton label="Loading the member" />
        )}
      </div>
    );
  }

  const member = part.data;
  const isSelf = member.membershipId === user?.activeTenant?.membershipId;
  const selected = draft ?? member.permissions;
  const changes =
    selected.filter((code) => !member.permissions.includes(code)).length +
    member.permissions.filter((code) => !selected.includes(code)).length;

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      await apiData(`/api/v1/members/${membershipId}/permissions`, {
        method: "PUT",
        body: { permissions: selected },
      });
      toast.success("Access saved", member.name);
      router.push("/settings/members");
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "That did not work. Check the connection.",
      );
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-lg">
      {back}
      <div className="flex flex-col gap-xs">
        <h1 className="text-page-title text-ink">Configure access for {member.name}</h1>
        <p className="text-small text-ink-secondary">
          {member.email} · Tick what this person may do. It applies from their next action.
        </p>
      </div>

      {member.isOwner ? (
        <Alert tone="info" title="The account owner can do everything">
          They hold every permission by owning this laboratory account, so there is nothing to
          configure.
        </Alert>
      ) : isSelf ? (
        <Alert tone="info" title="You cannot change your own permissions">
          Ask the account owner, or another administrator, to change them for you.
        </Alert>
      ) : (
        <>
          <PermissionPicker selected={selected} onChange={setDraft} disabled={saving} />
          {error ? <Alert tone="error">{error}</Alert> : null}
          <StickyBar
            edge="bottom"
            // Out through `main`'s own padding, so nothing shows below or beside it.
            className="-mx-xxl -mb-xl -bottom-xl! flex flex-wrap items-center justify-between gap-md border-t border-border bg-surface px-xxl py-md"
          >
            <span className="text-small text-ink-secondary" role="status">
              {changes === 0
                ? "No changes yet"
                : `${String(changes)} ${changes === 1 ? "change" : "changes"} not saved`}
            </span>
            <span className="flex items-center gap-md">
              <Button
                type="button"
                disabled={changes === 0 || saving}
                onClick={() => setDraft(null)}
              >
                Undo changes
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={changes === 0}
                loading={saving}
                loadingLabel="Saving…"
                onClick={() => void save()}
              >
                Save access
              </Button>
            </span>
          </StickyBar>
        </>
      )}
    </div>
  );
}
