"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";

import { CredentialNotice, ExistingAccountNotice, PasswordSetNotice } from "./credential-notice";
import type { MemberCredential } from "./types";

/**
 * The shortest password this form will set.
 *
 * Stated on both sides — `InviteMemberDto` carries the same bound — because
 * a refusal the browser can make before a request is one the administrator
 * reads beside the field rather than at the top of the drawer. The server's
 * copy is the one that is enforced.
 */
const MIN_PASSWORD_LENGTH = 8;

/**
 * The code `npm run tenant:create` gives a laboratory's first branch.
 *
 * It is the system's own convention rather than a schema fact — nothing
 * marks a branch as the main one, and nothing should start: a second column
 * saying which branch matters would have to be maintained, and every screen
 * reading it would have to decide what to do when a laboratory has none.
 * This is a default on one form, so matching the seeded code and falling
 * back is the right size of answer.
 */
const MAIN_BRANCH_CODE = "MAIN";

/**
 * Add somebody to this laboratory.
 *
 * Two steps rather than one, because the second step says something the
 * first cannot: which of three things happened. A password the
 * administrator set, a password the server minted and will never show
 * again, or an address that already had a platform account and keeps the
 * credential it has.
 *
 * ## The administrator sets the password
 *
 * The form carries `Password` and `Confirm password`, so the usual case is
 * that nothing unrecoverable is ever displayed: the person is told their
 * password by whoever added them. The server still mints one when the field
 * is omitted — `reset-password` works the same way — which is why
 * `CredentialNotice` is still reachable and still says the password cannot
 * be looked up.
 *
 * ## There is no permission picker here
 *
 * Removed by explicit instruction, 2026-12-25: adding somebody and deciding
 * what they may do are two decisions, and the second is being given its own
 * place. Access is configured afterwards from the member drawer, which
 * writes the same set through `PUT /members/:id/permissions`. An invitation
 * that grants nothing is a supported answer, not an incomplete form — the
 * server has said so since the per-member model shipped.
 *
 * ## One branch, chosen from a dropdown, defaulting to the main one
 *
 * A member may hold several branch grants and the member drawer still
 * edits them as a set; this form offers the one they start in, because
 * almost every laboratory has one branch and a checklist of one is a
 * question with no choice in it.
 *
 * The branch coded `MAIN` is selected to begin with, and a laboratory with
 * exactly one branch gets that one whatever it is called. Neither is a
 * claim the administrator cannot overrule — the dropdown still offers every
 * branch and `No branch yet`.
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
  const branches = useCatalogueOptions("branches");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  /**
   * Null until somebody chooses, which is not the same as "no branch".
   *
   * It lets the default below apply without an effect that would also
   * overwrite a deliberate "No branch yet" — and the branches arrive after
   * the first render, so the default cannot be decided in `useState`.
   */
  const [branchId, setBranchId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  /** Set once the invitation succeeds; the drawer then shows only this. */
  const [result, setResult] = useState<MemberCredential | null>(null);

  /**
   * The branch a new member starts in, until somebody says otherwise.
   *
   * The main branch where there is one, then the only branch where there is
   * only one — a laboratory that renamed its codes still gets a sensible
   * default, and one with several unrecognisable codes gets none rather
   * than a guess from list order. Granting a branch nobody chose is the
   * more harmful mistake of the two.
   */
  const defaultBranch =
    branches.find((branch) => branch.code?.toUpperCase() === MAIN_BRANCH_CODE) ??
    (branches.length === 1 ? branches[0] : undefined);

  const chosenBranch = branchId ?? defaultBranch?.value ?? "";

  function reset() {
    setEmail("");
    setName("");
    setPhone("");
    setPassword("");
    setConfirmation("");
    setBranchId(null);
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

    // Checked here and nowhere else: the confirmation is never sent, so the
    // server has nothing to compare it against. It exists to catch a typo in
    // a value that is about to become somebody's only way in.
    if (password !== confirmation) {
      setError("The two passwords do not match.");
      setDetails([]);
      return;
    }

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
            password,
            ...(chosenBranch === "" ? {} : { branchIds: [chosenBranch] }),
          },
        }),
      );
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setDetails(caught.details);
      } else {
        setError("Could not add the member. Check the connection and try again.");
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
        {/* Branched on `existingAccount` rather than on a null password,
            because the two now mean different things: an administrator who
            set the password also gets no credential back. */}
        {result.existingAccount ? (
          <ExistingAccountNotice email={result.member.email} onDone={finish} />
        ) : result.temporaryPassword === null ? (
          <PasswordSetNotice email={result.member.email} onDone={finish} />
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

        {/* `new-password` rather than `off`: it is what stops a browser
            offering the administrator's own saved credential here. */}
        <TextField
          label="Password"
          type="password"
          required
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={password}
          hint={`At least ${String(MIN_PASSWORD_LENGTH)} characters. Tell them what you set — nothing can look it up afterwards.`}
          onChange={(event) => setPassword(event.target.value)}
        />

        <TextField
          label="Confirm password"
          type="password"
          required
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />

        <SelectField
          label="Branch"
          value={chosenBranch}
          hint={
            branches.length === 0
              ? "This laboratory has no active branches."
              : "Where they work. More branches can be granted from their row afterwards."
          }
          onChange={(event) => setBranchId(event.target.value)}
        >
          <option value="">No branch yet</option>
          {branches.map((branch) => (
            <option key={branch.value} value={branch.value}>
              {branch.label}
            </option>
          ))}
        </SelectField>
      </form>
    </Drawer>
  );
}
