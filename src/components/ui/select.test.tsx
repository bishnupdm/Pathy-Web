// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Drawer } from "./drawer";
import { SelectField } from "./field";
import { Select } from "./select";

/**
 * The dropdown, held to what the native one gave for nothing: a name, the
 * keyboard, one `change` per choice, and one Escape that closes it and not
 * the drawer around it.
 */
function Subject({ onChange = vi.fn() }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SelectField
      label="Priority"
      required
      value={value}
      onChange={(event) => {
        setValue(event.target.value);
        onChange(event.target.value);
      }}
    >
      <option value="" />
      <option value="ROUTINE">Routine</option>
      <option value="HELD" disabled>
        Held
      </option>
      <option value="STAT">Stat</option>
    </SelectField>
  );
}

const box = () => screen.getByRole("combobox", { name: /^Priority/ });

describe("Select", () => {
  afterEach(cleanup);

  it("is named by its label and shows a blank option as a prompt", async () => {
    render(<Subject />);
    expect(box().textContent).toBe("Select…");

    await userEvent.click(box());
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Routine",
      "Held",
      "Stat",
    ]);
  });

  it("changes once per choice, and not when the same one is chosen again", async () => {
    const onChange = vi.fn();
    render(<Subject onChange={onChange} />);

    await userEvent.click(box());
    await userEvent.click(screen.getByRole("option", { name: "Stat" }));
    expect(box().textContent).toBe("Stat");
    expect(screen.queryByRole("listbox")).toBeNull();

    await userEvent.click(box());
    await userEvent.click(screen.getByRole("option", { name: "Stat" }));
    expect(onChange.mock.calls).toEqual([["STAT"]]);
  });

  it("works from the keyboard, skipping what is disabled", async () => {
    render(<Subject />);
    await userEvent.tab();
    expect(document.activeElement).toBe(box());

    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(box().textContent).toBe("Stat");

    // Typing finds an option, and commits nothing until Enter.
    await userEvent.keyboard("ro");
    expect(box().textContent).toBe("Stat");
    await userEvent.keyboard("{Enter}");
    expect(box().textContent).toBe("Routine");
    expect(document.activeElement).toBe(box());
  });

  it("closes on Escape without closing the drawer it is in", async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Order" onClose={onClose}>
        <Subject />
      </Drawer>,
    );

    await userEvent.click(box());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays shut while disabled", async () => {
    render(
      <Select aria-label="Agent" value="a" disabled>
        <option value="a">Nobody</option>
      </Select>,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Agent" }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
