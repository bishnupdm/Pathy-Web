import { fireEvent, screen } from "@testing-library/react";

/** Open a `Select` and choose the option reading `label`. */
export function chooseOption(control: HTMLElement, label: string): void {
  fireEvent.click(control);
  fireEvent.click(screen.getByRole("option", { name: label }));
}
