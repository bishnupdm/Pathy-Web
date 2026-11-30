// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Alert } from "./alert";
import { Button } from "./button";
import { SelectField, TextField } from "./field";
import { SearchInput } from "./search-input";
import { StatusBadge } from "../status-badge";
import { TableSkeleton } from "./skeleton";

/**
 * The guarantees the shared primitives make to every screen.
 *
 * Deliberately not exhaustive styling assertions — a class name changing is
 * not a regression. These cover the properties the design system treats as
 * rules: a status always carries its label, an error is announced, a
 * disabled control cannot be clicked twice, a loading region says so
 * (docs/UI_IMPLEMENTATION_PLAN.md §K.3).
 */

afterEach(cleanup);

describe("Button", () => {
  it("disables itself and announces the wait while loading", () => {
    render(
      <Button loading loadingLabel="Placing order…">
        Place order
      </Button>,
    );

    const button = screen.getByRole("button");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toContain("Placing order…");
  });

  it("cannot be clicked while loading, which is what stops a double submit", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button loading onClick={onClick}>
        Place order
      </Button>,
    );

    await user.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps its label when not loading", () => {
    render(<Button loadingLabel="Saving…">Save</Button>);
    expect(screen.getByRole("button").textContent).toBe("Save");
  });
});

describe("TextField", () => {
  it("associates its label, so the control is reachable by name", () => {
    render(<TextField label="Given name" />);
    expect(screen.getByLabelText("Given name")).toBeTruthy();
  });

  it("announces an error and points the control at it", () => {
    render(<TextField label="Phone" error="Enter a 10-digit number." />);

    const input = screen.getByLabelText("Phone");
    expect(input.getAttribute("aria-invalid")).toBe("true");

    const message = screen.getByRole("alert");
    expect(message.textContent).toBe("Enter a 10-digit number.");
    expect(input.getAttribute("aria-describedby")).toBe(message.id);
  });

  it("describes itself with a hint when there is no error", () => {
    render(<TextField label="Price" hint="Decimal amount, e.g. 250.00" />);

    const input = screen.getByLabelText("Price");
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? "")?.textContent).toContain("250.00");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives each instance its own id", () => {
    render(
      <>
        <TextField label="From" />
        <TextField label="To" />
      </>,
    );

    const from = screen.getByLabelText("From");
    const to = screen.getByLabelText("To");
    expect(from.id).not.toBe(to.id);
  });
});

describe("SelectField", () => {
  it("associates its label", () => {
    render(
      <SelectField label="Priority">
        <option value="ROUTINE">Routine</option>
      </SelectField>,
    );
    expect(screen.getByLabelText("Priority")).toBeTruthy();
  });
});

describe("SearchInput", () => {
  it("generates its own id, so two on one page do not collide", () => {
    render(
      <>
        <SearchInput label="Search patients" />
        <SearchInput label="Search tests" />
      </>,
    );

    const patients = screen.getByLabelText("Search patients");
    const tests = screen.getByLabelText("Search tests");
    expect(patients.id).toBeTruthy();
    expect(patients.id).not.toBe(tests.id);
  });

  it("offers a clear only while there is something to clear", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();

    const { rerender } = render(
      <SearchInput label="Search samples" value="" onChange={vi.fn()} onClear={onClear} />,
    );
    expect(screen.queryByRole("button", { name: /clear/i })).toBeNull();

    rerender(
      <SearchInput label="Search samples" value="SMP-01" onChange={vi.fn()} onClear={onClear} />,
    );
    await user.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe("StatusBadge", () => {
  it("always renders the label text, never colour alone", () => {
    render(<StatusBadge tone="verified">Verified</StatusBadge>);
    expect(screen.getByText("Verified")).toBeTruthy();
  });

  it("hides the decorative glyph from assistive technology", () => {
    const { container } = render(<StatusBadge tone="rejected">Rejected</StatusBadge>);

    const hidden = container.querySelectorAll('[aria-hidden="true"]');
    expect(hidden.length).toBe(1);
    // The badge announces its word and nothing else.
    expect(container.textContent).toBe("!Rejected");
  });

  it("renders a sync tone from the sync palette", () => {
    render(<StatusBadge syncTone="offline">Offline</StatusBadge>);
    expect(screen.getByText("Offline")).toBeTruthy();
  });

  it("keeps the label in the dot variant too", () => {
    render(
      <StatusBadge tone="pending" variant="dot">
        Awaiting collection
      </StatusBadge>,
    );
    expect(screen.getByText("Awaiting collection")).toBeTruthy();
  });
});

describe("Alert", () => {
  it("announces an error", () => {
    render(<Alert tone="error">That order is already invoiced.</Alert>);
    expect(screen.getByRole("alert").textContent).toContain("already invoiced");
  });

  it("uses a quieter role for everything else, so it does not interrupt", () => {
    render(<Alert tone="success">Payment recorded.</Alert>);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Payment recorded.");
  });
});

describe("TableSkeleton", () => {
  it("says what is loading instead of drawing silent grey boxes", () => {
    render(<TableSkeleton columns={4} rows={3} label="Loading patients" />);

    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-busy")).toBe("true");
    expect(within(region).getByText("Loading patients")).toBeTruthy();
  });
});
