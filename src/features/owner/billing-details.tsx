"use client";

import { useState } from "react";

import { apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EditablePanel } from "@/components/ui/editable-panel";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ModalActions, reasonOf } from "@/features/profile/steps";
import type { BillingDetails, PlanView } from "./types";

type Draft = Record<keyof BillingDetails, string>;

const draftOf = (details: BillingDetails | null): Draft => ({
  name: details?.name ?? "",
  address: details?.address ?? "",
  stateCode: details?.stateCode ?? "",
  gstin: details?.gstin ?? "",
});

/** An open form's words, and the one request that saves them. */
function useDetails(view: PlanView, onSaved: (view: PlanView) => void) {
  const [draft, setDraft] = useState(() => draftOf(view.details));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiData<PlanView>("/api/v1/account/plan/details", { method: "PUT", body: draft }),
      );
    } catch (caught) {
      setError(reasonOf(caught));
    } finally {
      setSaving(false);
    }
  }

  return { draft, setDraft, saving, error, setError, save };
}

function Fields({
  draft,
  states,
  onChange,
}: {
  draft: Draft;
  states: PlanView["states"];
  onChange: (draft: Draft) => void;
}) {
  const set = (field: keyof Draft) => (event: { target: { value: string } }) =>
    onChange({ ...draft, [field]: event.target.value });
  return (
    <div className="grid gap-lg tablet:grid-cols-2">
      <div className="tablet:col-span-2">
        <TextField
          label="Name on the invoice"
          required
          maxLength={200}
          autoComplete="organization"
          value={draft.name}
          onChange={set("name")}
        />
      </div>
      <div className="tablet:col-span-2">
        <TextAreaField
          label="Address"
          required
          rows={3}
          maxLength={500}
          autoComplete="street-address"
          value={draft.address}
          onChange={set("address")}
        />
      </div>
      <SelectField label="State" required value={draft.stateCode} onChange={set("stateCode")}>
        <option value="">Choose the state</option>
        {Object.entries(states)
          .sort(([, one], [, other]) => one.localeCompare(other))
          .map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
      </SelectField>
      <TextField
        label="GSTIN"
        hint="Leave it empty if you do not have one."
        maxLength={15}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={draft.gstin}
        onChange={(event) => onChange({ ...draft, gstin: event.target.value.toUpperCase() })}
      />
    </div>
  );
}

/** Who the invoices are made out to. */
export function BillingDetailsPanel({
  view,
  onSaved,
}: {
  view: PlanView;
  onSaved: (view: PlanView) => void;
}) {
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const form = useDetails(view, (saved) => {
    onSaved(saved);
    setEditing(false);
    toast.success("Billing details are saved");
  });
  const { details, states } = view;

  return (
    <EditablePanel
      title="Billing details"
      canEdit
      editing={editing}
      editLabel={details ? "Edit" : "Add"}
      onEdit={() => {
        form.setDraft(draftOf(details));
        form.setError(null);
        setEditing(true);
      }}
      onCancel={() => setEditing(false)}
      onSave={() => void form.save()}
      saving={form.saving}
      error={editing ? form.error : null}
      footnote="Printed on your next invoice. Invoices already paid do not change."
    >
      {editing ? (
        <Fields draft={form.draft} states={states} onChange={form.setDraft} />
      ) : (
        <DescriptionList>
          <Fact label="Name on the invoice" empty="Not added yet">
            {details?.name}
          </Fact>
          <Fact label="Address" empty="Not added yet">
            {details ? <span className="whitespace-pre-line">{details.address}</span> : undefined}
          </Fact>
          <Fact label="State" empty="Not added yet">
            {details ? states[details.stateCode] : undefined}
          </Fact>
          <Fact label="GSTIN" mono={Boolean(details?.gstin)} empty="None">
            {details?.gstin ?? undefined}
          </Fact>
        </DescriptionList>
      )}
    </EditablePanel>
  );
}

/** The same, asked for on the way to paying: an invoice must say who it is for. */
export function BillingDetailsFirst({
  view,
  onSaved,
  onClose,
}: {
  view: PlanView;
  onSaved: (view: PlanView) => void;
  onClose: () => void;
}) {
  const form = useDetails(view, onSaved);
  return (
    <Modal open title="Who is the invoice for?" onClose={onClose}>
      <form
        className="flex flex-col gap-lg"
        onSubmit={(event) => {
          event.preventDefault();
          if (!form.saving) void form.save();
        }}
      >
        {form.error ? <Alert tone="error">{form.error}</Alert> : null}
        <Fields draft={form.draft} states={view.states} onChange={form.setDraft} />
        <ModalActions
          onClose={onClose}
          busy={form.saving}
          label="Save and continue"
          busyLabel="Saving…"
        />
      </form>
    </Modal>
  );
}
