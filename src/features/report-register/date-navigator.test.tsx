// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { chooseOption } from "@/components/ui/select.testing";
import { DateNavigator } from "./date-navigator";

const onChange = vi.fn();

function Harness() {
  const [window, setWindow] = useState({ from: "2026-12-26", to: "2026-12-26" });
  return (
    <DateNavigator
      {...window}
      onChange={(next) => {
        onChange(next);
        setWindow(next);
      }}
    />
  );
}

describe("the day a register is reading", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 26, 12) });
    render(<Harness />);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const date = () => screen.getByRole("combobox", { name: "Date" });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("says the day in words as the arrows move it", () => {
    expect(date().textContent).toBe("Today");
    expect(screen.getByRole("button", { name: "Next day" })).toHaveProperty("disabled", true);

    press("Previous day");
    expect(date().textContent).toBe("Yesterday");
    press("Previous day");
    expect(date().textContent).toMatch(/^Thu,? 24 Dec$/);
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-24", to: "2026-12-24" });
  });

  it("steps a range by its own length", () => {
    chooseOption(date(), "Last 7 days");
    press("Previous period");
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-13", to: "2026-12-19" });
    expect(date().textContent).toBe("13 Dec – 19 Dec");
  });

  it("shows date boxes only while dates are being chosen", () => {
    expect(screen.queryByLabelText("From")).toBeNull();
    chooseOption(date(), "Choose dates…");

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-10" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-10", to: "2026-12-10" });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-12" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-10", to: "2026-12-12" });

    chooseOption(date(), "Today");
    expect(screen.queryByLabelText("From")).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-26", to: "2026-12-26" });
  });
});
