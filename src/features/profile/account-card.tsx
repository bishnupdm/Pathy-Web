"use client";

import { useState } from "react";
import { Mail, Phone } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { CurrentUser } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Avatar } from "@/components/ui/avatar";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EditablePanel } from "@/components/ui/editable-panel";
import { TextField } from "@/components/ui/field";

/**
 * Your own name, address and telephone number.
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
 * ## The role is not here
 *
 * Access is granted, never claimed, so it is on `AccessCard` beside this one
 * with the rest of what an administrator decides.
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
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The page narrows this before rendering the card; repeated rather than
  // asserted, for the reason the page gives.
  if (!user) return null;

  const editing = draft !== null;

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
      toast.success("Your details are saved");
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : "Those changes could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditablePanel
      title="Your details"
      className="h-full"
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
      {editing ? (
        <div className="grid gap-lg tablet:grid-cols-2">
          <div className="tablet:col-span-2">
            <TextField
              label="Name"
              value={draft.name}
              maxLength={200}
              required
              autoComplete="name"
              onChange={(event) => change("name", event.target.value)}
            />
          </div>
          <TextField
            label="Email"
            type="email"
            value={draft.email}
            maxLength={255}
            required
            autoComplete="email"
            hint="You sign in with this address."
            onChange={(event) => change("email", event.target.value)}
          />
          <TextField
            label="Phone"
            type="tel"
            value={draft.phone}
            maxLength={30}
            autoComplete="tel"
            onChange={(event) => change("phone", event.target.value)}
          />
        </div>
      ) : (
        <>
          <div className="mb-xl flex items-center gap-lg">
            <Avatar name={user.name} email={user.email} size="xl" />
            <p className="min-w-0 text-section-title wrap-anywhere text-ink">
              {user.name || user.email}
            </p>
          </div>
          <DescriptionList columns={2}>
            <Fact
              label="Email, used to sign in"
              icon={<Mail aria-hidden="true" className="size-3.5 shrink-0" />}
            >
              {user.email}
            </Fact>
            <Fact
              label="Phone"
              empty="Not added yet"
              icon={<Phone aria-hidden="true" className="size-3.5 shrink-0" />}
            >
              {user.phone ?? undefined}
            </Fact>
          </DescriptionList>
        </>
      )}
    </EditablePanel>
  );
}
