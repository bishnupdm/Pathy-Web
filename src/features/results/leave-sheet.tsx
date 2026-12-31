"use client";

import { useRef } from "react";

import { useLeaveGuard } from "@/lib/use-leave-guard";
import { Button } from "@/components/ui/button";
import { Modal, useModalDescriptionId } from "@/components/ui/modal";
import type { SheetEntry } from "./sheet-header";

/**
 * Asks before what was typed on a sheet is lost by going somewhere else, most often to
 * the case's next test. Saving it and going on is one press.
 */
export function LeaveSheet({ entry, test }: { entry: SheetEntry; test: string }) {
  const leaving = useLeaveGuard(entry.changed);
  const describedById = useModalDescriptionId();
  const first = useRef<HTMLButtonElement>(null);
  const canSave = entry.canSave !== false;

  async function saveAndGo() {
    // Why it was not saved is said under the sheet's own buttons.
    if (await entry.onSend("save")) leaving.confirm();
    else leaving.cancel();
  }

  return (
    <Modal
      open={leaving.asking}
      title="Save before you go?"
      onClose={leaving.cancel}
      describedById={describedById}
      initialFocus={first}
      footer={
        <>
          <Button ref={canSave ? undefined : first} type="button" onClick={leaving.cancel}>
            Stay here
          </Button>
          <Button type="button" disabled={entry.busy !== null} onClick={leaving.confirm}>
            Leave without saving
          </Button>
          {canSave ? (
            <Button
              ref={first}
              type="button"
              variant="primary"
              loading={entry.busy === "save"}
              loadingLabel="Saving…"
              disabled={entry.busy !== null}
              onClick={() => void saveAndGo()}
            >
              Save draft
            </Button>
          ) : null}
        </>
      }
    >
      <p id={describedById} className="text-body text-ink">
        What you typed in {test} is not saved yet.
        {canSave ? null : " Correct the highlighted values to save it."}
      </p>
    </Modal>
  );
}
