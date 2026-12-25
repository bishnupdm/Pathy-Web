"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { CurrentUser } from "@/lib/auth-context";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EditablePanel } from "@/components/ui/editable-panel";
import { TextField } from "@/components/ui/field";

/**
 * Your own name, address and telephone number — and the role you hold.
 *
 * Asked for directly, 2026-12-25: *name, email, phone, role — editable
 * except role.* Before it, `/profile` could show none of the first three
 * except the email: `/auth/me` carried no name and no phone at all (§O.1),
 * and there was no self-service write of any kind — a technician with a
 * misspelled name asked an administrator, who was then **refused** if that
 * person also worked for a second laboratory
 * (`MembersService.assertSoleTenant`). `PATCH /auth/me` is the answer to
 * that, and this card is its screen.
 *
 * ## The role is a fact, and that is not a limitation to be fixed
 *
 * Access is granted, never claimed. A field here would offer the one change
 * that would make a permission system decorative, and the server has no
 * route for it: roles move through `PUT /roles/:id` and
 * `PATCH /members/:id/roles`, both of which require authority this caller
 * does not necessarily have over themselves. It reads as a fact beside the
 * editable three, and the alert under the card says who changes it.
 *
 * ## The email is the sign-in address, and it is editable
 *
 * It is this account's credential — so the field says so, in a hint rather
 * than in an alert the reader has already dismissed. Two things are true of
 * changing it, and both are deliberate: the **session survives** (sessions
 * key on the user id, so nobody is signed out mid-sheet), and the address
 * is **normalised to lower case and trimmed** exactly as `LoginDto`
 * normalises it, or the address stored would not be one they could sign in
 * with. There is no verification email, because this application sends
 * reports and nothing else; a typo is corrected by signing in with the old
 * address until the new one works, which is why the hint names it as the
 * sign-in address rather than calling it "contact email".
 */

type Draft = { name: string; email: string; phone: string };

export function AccountCard() {
  const { user, applyUser } = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The page narrows this before rendering the card; repeated rather than
  // asserted, for the reason the page gives.
  if (!user) return null;

  const editing = draft !== null;
  const roleNames = user.activeTenant?.roles.length
    ? user.activeTenant.roles.map((role) => role.name).join(", ")
    : undefined;

  function edit(): void {
    if (!user) return;
    setError(null);
    setDraft({ name: user.name, email: user.email, phone: user.phone ?? "" });
  }

  function cancel(): void {
    setError(null);
    setDraft(null);
  }

  function change(field: keyof Draft, value: string): void {
    setDraft((current) => (current ? { ...current, [field]: value } : current));
  }

  async function save(): Promise<void> {
    if (!draft) return;

    setSaving(true);
    setError(null);
    try {
      // The whole card in one request. `phone: ""` clears the column, which
      // is what the server reads a blank as — so an emptied box means "I
      // have no telephone number", not "leave it alone".
      const updated = await apiData<CurrentUser>("/api/v1/auth/me", {
        method: "PATCH",
        body: { name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() },
      });
      applyUser(updated);
      setDraft(null);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : "Those changes could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditablePanel
      title="Account"
      // Everybody may edit their own account: the resource is the caller's
      // own identity, which is why `PATCH /auth/me` declares no permission
      // code either.
      canEdit
      editing={editing}
      onEdit={edit}
      onCancel={cancel}
      onSave={() => void save()}
      saving={saving}
      error={error}
    >
      <DescriptionList columns={3}>
        {editing ? (
          <>
            <TextField
              label="Name"
              value={draft.name}
              maxLength={200}
              required
              onChange={(event) => change("name", event.target.value)}
            />
            <TextField
              label="Email"
              type="email"
              value={draft.email}
              maxLength={255}
              required
              hint="You sign in with this address."
              onChange={(event) => change("email", event.target.value)}
            />
            <TextField
              label="Phone"
              type="tel"
              value={draft.phone}
              maxLength={30}
              onChange={(event) => change("phone", event.target.value)}
            />
          </>
        ) : (
          <>
            <Fact label="Name">{user.name}</Fact>
            <Fact label="Email">{user.email}</Fact>
            <Fact label="Phone">{user.phone ?? undefined}</Fact>
          </>
        )}

        {/* **The role, in both modes and a field in neither.** Named access,
            not authority: what it lets this person do is `permissions`, and
            nothing in the application branches on this string — two
            laboratories can call the same grant different things (§O.2). */}
        <Fact label="Role">{roleNames}</Fact>
      </DescriptionList>
    </EditablePanel>
  );
}
