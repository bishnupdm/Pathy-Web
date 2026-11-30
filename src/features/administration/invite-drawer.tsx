"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextField } from "@/components/ui/field";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";

import { CheckboxGroup } from "./checkbox-group";
import { CredentialNotice, ExistingAccountNotice } from "./credential-notice";
import type { MemberCredential } from "./types";

/**
 * Invite somebody into this laboratory.
 *
 * Two steps rather than one, because the second step carries something that
 * cannot be recovered. The form submits, and then the drawer stops being a
 * form and becomes the one and only presentation of the new credential — the
 * close affordances are deliberately gone until the administrator confirms
 * they have handed it over.
 *
 * Roles and branches are offered up front rather than left to a follow-up
 * edit. A member created with neither can sign in and see nothing, which
 * looks to them exactly like a broken account.
 */
export function InviteDrawer({
  open,
  onClose,
  onInvited,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: () => void;
}) {
  const roles = useCatalogueOptions("roles");
  const branches = useCatalogueOptions("branches");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  /** Set once the invitation succeeds; the drawer then shows only this. */
  const [result, setResult] = useState<MemberCredential | null>(null);

  function reset() {
    setEmail("");
    setName("");
    setPhone("");
    setRoleIds([]);
    setBranchIds([]);
    setError(null);
    setDetails([]);
    setResult(null);
  }

  /** Closing after a successful invitation must refresh the list behind it. */
  function finish() {
    const invited = result !== null;
    reset();
    onClose();
    if (invited) onInvited();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setDetails([]);

    try {
      setResult(
        await apiData<MemberCredential>("/api/v1/members", {
          method: "POST",
          body: {
            email,
            name,
            ...(phone.trim() === "" ? {} : { phone }),
            roleIds,
            branchIds,
          },
        }),
      );
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setDetails(caught.details);
      } else {
        setError("Could not send the invitation. Check the connection and try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <Drawer
        open={open}
        title="Member added"
        // Not `onClose`: dismissing by Escape or the backdrop would throw
        // away a password nothing can recover.
        onClose={finish}
      >
        {result.temporaryPassword === null ? (
          <ExistingAccountNotice email={result.member.email} onDone={finish} />
        ) : (
          <CredentialNotice
            password={result.temporaryPassword}
            email={result.member.email}
            onDone={finish}
          />
        )}
      </Drawer>
    );
  }

  return (
    <Drawer
      open={open}
      title="Add a member"
      onClose={finish}
      footer={
        <>
          <Button type="button" onClick={finish} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="invite-member"
            variant="primary"
            loading={saving}
            loadingLabel="Adding…"
          >
            Add member
          </Button>
        </>
      }
    >
      <form
        id="invite-member"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-lg"
      >
        {error ? (
          <Alert tone="error">
            <p>{error}</p>
            {details.length > 0 ? (
              <ul className="mt-xs list-inside list-disc">
                {details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        <TextField
          label="Email address"
          type="email"
          required
          autoComplete="off"
          value={email}
          hint="This is how they sign in. If they already use this system, they keep their existing password."
          onChange={(event) => setEmail(event.target.value)}
        />

        <TextField
          label="Full name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />

        <TextField label="Phone" value={phone} onChange={(event) => setPhone(event.target.value)} />

        <CheckboxGroup
          legend="Roles"
          choices={roles.map((role) => ({ value: role.value, label: role.label }))}
          selected={roleIds}
          onChange={setRoleIds}
          empty="This laboratory has no roles yet. Create one first, or add them without a role and grant it later."
        />

        <CheckboxGroup
          legend="Branches"
          choices={branches.map((branch) => ({ value: branch.value, label: branch.label }))}
          selected={branchIds}
          onChange={setBranchIds}
          empty="This laboratory has no active branches."
        />
      </form>
    </Drawer>
  );
}
