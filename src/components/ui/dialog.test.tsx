// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ConfirmDialog } from "./confirm-dialog";
import { Drawer } from "./drawer";
import { Modal } from "./modal";

/**
 * The four guarantees `useDialog` owes anything claiming `aria-modal`.
 *
 * These are the highest-value tests in the component layer: both `Drawer`
 * and `Modal` previously declared `aria-modal="true"` while trapping
 * nothing, and a regression here is silent — the dialog still looks right
 * and the keyboard quietly walks out of it
 * (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #3, #4, §K.3).
 */

afterEach(cleanup);

// `next/navigation` is not needed by these components, but jsdom has no
// layout engine, so `offsetParent` is null for everything. The tabbable
// filter relies on it, which would make every control look hidden.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

describe("Drawer", () => {
  it("moves focus into the panel when opened", async () => {
    render(
      <Drawer open title="Edit patient" onClose={vi.fn()}>
        <input aria-label="Given name" />
      </Drawer>,
    );

    expect(document.activeElement).toBe(screen.getByLabelText("Given name"));
  });

  it("cycles Tab within the panel rather than escaping to the page behind", async () => {
    const user = userEvent.setup();

    render(
      <>
        <button type="button">Behind the drawer</button>
        <Drawer open title="Edit patient" onClose={vi.fn()}>
          <input aria-label="Given name" />
          <input aria-label="Family name" />
        </Drawer>
      </>,
    );

    const given = screen.getByLabelText("Given name");
    const family = screen.getByLabelText("Family name");
    const close = screen.getByRole("button", { name: "Close" });
    const outside = screen.getByRole("button", { name: "Behind the drawer" });

    expect(document.activeElement).toBe(given);

    await user.tab();
    expect(document.activeElement).toBe(family);

    // Close is the last tabbable in the panel; the next Tab must wrap to the
    // first, not reach the button on the page behind.
    await user.tab();
    expect(document.activeElement).toBe(close);

    await user.tab();
    expect(document.activeElement).toBe(given);
    expect(document.activeElement).not.toBe(outside);
  });

  it("wraps backwards too", async () => {
    const user = userEvent.setup();

    render(
      <Drawer open title="Edit patient" onClose={vi.fn()}>
        <input aria-label="Given name" />
      </Drawer>,
    );

    expect(document.activeElement).toBe(screen.getByLabelText("Given name"));

    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Drawer open title="Edit patient" onClose={onClose}>
        <input aria-label="Given name" />
      </Drawer>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("locks background scroll while open and releases it on close", async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <Drawer open={open} title="Edit patient" onClose={() => setOpen(false)}>
          <input aria-label="Given name" />
        </Drawer>
      );
    }

    const user = userEvent.setup();
    render(<Harness />);

    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("");
  });

  it("restores focus to whatever opened it", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Register patient
          </button>
          <Drawer open={open} title="Register patient" onClose={() => setOpen(false)}>
            <input aria-label="Given name" />
          </Drawer>
        </>
      );
    }

    const user = userEvent.setup();
    render(<Harness />);

    const trigger = screen.getByRole("button", { name: "Register patient" });
    await user.click(trigger);
    expect(document.activeElement).toBe(screen.getByLabelText("Given name"));

    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Modal", () => {
  it("is a dialog by default and an alertdialog when the tone is danger", () => {
    const { rerender } = render(
      <Modal open title="Release report" onClose={vi.fn()}>
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole("dialog")).toBeTruthy();

    rerender(
      <Modal open title="Release report" onClose={vi.fn()} tone="danger">
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});

describe("one dialog over another", () => {
  it("gives the keyboard to the top one, and leaves the one below open", async () => {
    const user = userEvent.setup();
    const closeDrawer = vi.fn();
    const Both = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Drawer open title="Edit patient" onClose={closeDrawer}>
            <input aria-label="Given name" />
          </Drawer>
          <Modal open={open} title="Report the problem" onClose={() => setOpen(false)}>
            <input aria-label="What were you doing?" />
            <input aria-label="Mobile number" />
          </Modal>
        </>
      );
    };
    render(<Both />);

    expect(document.activeElement).toBe(screen.getByLabelText("What were you doing?"));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText("Mobile number"));

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Report the problem" })).toBeNull();
    expect(closeDrawer).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(closeDrawer).toHaveBeenCalledOnce();
  });
});

describe("ConfirmDialog", () => {
  it("opens focus on Cancel, so a stray Enter dismisses rather than commits", () => {
    render(
      <ConfirmDialog
        open
        title="Release report?"
        consequence="This will make the report available to the patient."
        confirmLabel="Release report"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("states the consequence as the dialog's accessible description", () => {
    render(
      <ConfirmDialog
        open
        title="Release report?"
        consequence="The released version cannot be edited."
        confirmLabel="Release report"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? "")?.textContent).toContain(
      "The released version cannot be edited.",
    );
  });

  it("blocks confirmation while a precondition is unmet", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <ConfirmDialog
        open
        disabled
        title="Send back to the technician"
        consequence="The values stay on the sheet and become editable again."
        confirmLabel="Send back"
        tone="destructive"
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Send back" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
