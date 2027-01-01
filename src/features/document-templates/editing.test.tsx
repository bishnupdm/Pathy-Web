// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";

import { ColorWell, Millimetres } from "./controls";
import { EditableText, Selectable } from "./editable";
import type { DraftResolution } from "./apply-draft";
import type { Branding, DocumentTemplate } from "./types";
import { useEditor } from "./use-editor";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useWorkspace } from "./use-workspace";

/**
 * Editing a template without losing or misplacing anything
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.9).
 */

const { apiData, push } = vi.hoisted(() => ({ apiData: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiData, ApiError: class ApiError extends Error {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const resolution = (branch: Partial<DraftResolution["branch"]> = {}) =>
  ({
    branch: {
      legalName: null,
      name: "Main Branch",
      phone: null,
      email: null,
      address: null,
      accreditationNumber: null,
      footerText: null,
      ...branch,
    },
    fallback: { CLASSIC: {}, CURVE: {} },
  }) as DraftResolution;

const template = (over: Partial<DocumentTemplate> = {}) =>
  ({
    headerShowContact: true,
    headerShowAddress: true,
    headerShowWebsite: true,
    footerMode: "BUILT",
    footerAccreditationText: null,
    footerCertificationText: null,
    footerThankYouText: null,
    footerRegistrationText: null,
    isOverride: false,
    ...over,
  }) as DocumentTemplate;

const branding = (over: Partial<Branding> = {}) =>
  ({ name: "Lab", phone: null, email: null, address: null, website: null, ...over }) as Branding;

beforeEach(() => {
  apiData.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe("what an edit on the page writes to", () => {
  const editor = (
    b: Partial<Branding>,
    t: Partial<DocumentTemplate> = {},
    r: Partial<DraftResolution["branch"]> = {},
  ) => {
    const onBranding = vi.fn();
    const onTemplate = vi.fn();
    const { result } = renderHook(() =>
      useEditor({
        branding: branding(b),
        template: template(t),
        resolution: resolution(r),
        onBranding,
        onTemplate,
      }),
    );
    return { edit: result.current, onBranding, onTemplate };
  };

  it("changes the website when the address above it is hidden", () => {
    const { edit, onBranding } = editor(
      { address: "1 Road", website: "x.test" },
      { headerShowAddress: false },
    );
    edit.setText("branding.contact.WEB", "y.test");
    expect(onBranding).toHaveBeenCalledWith({ website: "y.test" });
  });

  it("changes the certification when it is the only claim", () => {
    const { edit, onTemplate } = editor({}, { footerCertificationText: "ISO 15189" });
    edit.setText("footer.badge.0", "ISO 9001");
    expect(onTemplate).toHaveBeenCalledWith({ footerCertificationText: "ISO 9001" });

    edit.setText("footer.badge.1", "NABL");
    expect(onTemplate).toHaveBeenLastCalledWith({ footerAccreditationText: "NABL" });
  });

  it("leaves a branch's own values alone, and still finds the row beneath", () => {
    const { edit, onBranding } = editor(
      { email: "a@lab.test" },
      {},
      { legalName: "Branch Pvt Ltd", phone: "+91 1" },
    );
    expect(edit.locked?.("branding.name")).toBe(true);
    expect(edit.locked?.("branding.contact.PHONE")).toBe(true);
    expect(edit.locked?.("branding.contact.EMAIL")).toBe(false);

    edit.setText("branding.contact.PHONE", "+91 2");
    expect(onBranding).not.toHaveBeenCalled();
    edit.setText("branding.contact.EMAIL", "b@lab.test");
    expect(onBranding).toHaveBeenCalledWith({ email: "b@lab.test" });
  });
});

describe("text on the page", () => {
  const edit = () => ({ selected: null, select: vi.fn(), setText: vi.fn() });

  it("is not an edit when nothing was typed", () => {
    const controller = edit();
    render(<EditableText field="branding.name" value="Lab" edit={controller} />);
    fireEvent.focus(screen.getByText("Lab"));
    fireEvent.blur(screen.getByText("Lab"));
    expect(controller.setText).not.toHaveBeenCalled();
  });

  it("cannot be typed over when it is locked", () => {
    render(
      <EditableText
        field="branding.name"
        value="Branch"
        edit={{ ...edit(), locked: () => true }}
      />,
    );
    expect(screen.getByText("Branch").hasAttribute("contenteditable")).toBe(false);
  });
});

describe("keys and clicks on a band", () => {
  const band = () => {
    const edit = { selected: null, select: vi.fn(), setText: vi.fn() };
    render(
      <Selectable field="header" label="Header band" edit={edit}>
        <svg role="img" aria-label="logo" />
        <EditableText field="branding.name" value="Lab" edit={edit} />
      </Selectable>,
    );
    return edit;
  };

  it("leaves the space bar to the text", () => {
    const edit = band();
    // `true` means nothing prevented the browser from typing it.
    expect(fireEvent.keyDown(screen.getByText("Lab"), { key: " " })).toBe(true);
    expect(edit.select).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText("Header band"), { key: " " });
    expect(edit.select).toHaveBeenCalledWith("header");
  });

  it("opens from the logo, and not from text", () => {
    const edit = band();
    fireEvent.click(screen.getByText("Lab"));
    expect(edit.select).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("logo"));
    expect(edit.select).toHaveBeenCalledWith("header");
  });

  it("puts the text back on Escape", () => {
    const edit = band();
    const name = screen.getByText("Lab");
    name.focus();
    name.textContent = "Typo";
    fireEvent.keyDown(name, { key: "Escape" });
    fireEvent.blur(name);
    expect(name.textContent).toBe("Lab");
    expect(edit.setText).not.toHaveBeenCalled();
  });
});

describe("a colour", () => {
  it("goes no further until it is whole", () => {
    const onChange = vi.fn();
    render(<ColorWell label="Accent" value={null} fallback="#17b3a3" onChange={onChange} />);
    const box = screen.getByLabelText("Accent hex value");

    fireEvent.change(box, { target: { value: "#8b1" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Use a code like #17b3a3")).toBeTruthy();
    fireEvent.change(box, { target: { value: "8B1E3F" } });
    expect(onChange).toHaveBeenCalledWith("#8b1e3f");
  });
});

describe("a size in millimetres", () => {
  const Field = ({ onChange }: { onChange: (value: number) => void }) => {
    const [value, setValue] = useState(12);
    return (
      <Millimetres
        label="Top margin"
        min={3}
        max={40}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  };
  const type = (input: HTMLElement, value: string) =>
    fireEvent.change(input, { target: { value } });

  it("can be typed one digit at a time", () => {
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    const input = screen.getByLabelText<HTMLInputElement>("Top margin");

    type(input, "2");
    expect(input.value).toBe("2");
    expect(onChange).not.toHaveBeenCalled();
    type(input, "25");
    fireEvent.blur(input);
    expect(input.value).toBe("25");
    expect(onChange.mock.calls).toEqual([[25]]);
  });

  it("settles on an allowed size, or the old one when emptied", () => {
    render(<Field onChange={vi.fn()} />);
    const input = screen.getByLabelText<HTMLInputElement>("Top margin");

    type(input, "");
    fireEvent.blur(input);
    expect(input.value).toBe("12");
    type(input, "90");
    fireEvent.blur(input);
    expect(input.value).toBe("40");
  });
});

describe("saving", () => {
  const branch = "11111111-1111-4111-8111-111111111111";

  const open = async (branchId: string | null) => {
    apiData.mockImplementation((path: string, options?: { method?: string }) => {
      if (options?.method !== undefined) return Promise.resolve({});
      if (path.endsWith("/branding")) return Promise.resolve(branding());
      if (path.includes("/preview")) return Promise.resolve({ chrome: {}, document: {} });
      return Promise.resolve(template());
    });
    const { result } = renderHook(() => useWorkspace("REPORT", branchId));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    return result;
  };
  const writes = () =>
    (apiData.mock.calls as [string, { method?: string } | undefined][])
      .filter(([, options]) => options?.method !== undefined)
      .map(([path, options]) => `${options?.method ?? ""} ${path.replace("/api/v1", "")}`);

  it("gives a branch its own template before changing it, and leaves the branding", async () => {
    const result = await open(branch);
    act(() => {
      result.current.editTemplate({ headerHeightMm: 50 });
    });
    await act(() => result.current.save());

    expect(writes()).toEqual([
      `POST /document-templates/REPORT/override?branchId=${branch}`,
      `PUT /document-templates/REPORT?branchId=${branch}`,
    ]);
  });

  it("writes nothing when the branch cannot be given one", async () => {
    const result = await open(branch);
    act(() => {
      result.current.editTemplate({ headerHeightMm: 50 });
      result.current.editBranding({ name: "New" });
    });
    apiData.mockRejectedValueOnce(new Error("refused"));
    await act(() => result.current.save());

    expect(writes()).toHaveLength(1);
    expect(result.current.dirty).toBe(true);
    expect(result.current.error).not.toBeNull();
  });

  it("keeps what was typed while it was saving", async () => {
    const result = await open(null);
    act(() => {
      result.current.editBranding({ name: "First" });
    });
    await act(async () => {
      const saving = result.current.save();
      result.current.editBranding({ name: "Second" });
      await saving;
    });
    expect(result.current.branding?.name).toBe("Second");
    expect(result.current.dirty).toBe(true);
  });

  it("offers another try when nothing could be loaded", async () => {
    apiData.mockRejectedValue(new Error("down"));
    const { result } = renderHook(() => useWorkspace("REPORT", null));
    await waitFor(() => {
      expect(result.current.failed).toBe(true);
    });
    act(() => {
      result.current.reload();
    });
    expect(result.current.failed).toBe(false);
  });

  it("does not give a branch a template for a branding change", async () => {
    const result = await open(branch);
    act(() => {
      result.current.editBranding({ name: "New" });
    });
    await act(() => result.current.save());
    expect(writes()).toEqual(["PUT /branding", "PUT /document-templates/REPORT"]);
  });
});

describe("leaving with unsaved changes", () => {
  it("asks before following a link, and goes only when told to", () => {
    const { result } = renderHook(() => useLeaveGuard(true));
    render(<a href="/bills">Bills</a>);

    expect(fireEvent.click(screen.getByText("Bills"))).toBe(false);
    expect(result.current.asking).toBe(true);
    expect(push).not.toHaveBeenCalled();

    act(() => {
      result.current.confirm();
    });
    expect(push).toHaveBeenCalledWith("/bills");
  });

  describe("with the browser's Back button", () => {
    const back = (over: object = {}) =>
      Object.assign(new Event("navigate", { cancelable: true }), {
        navigationType: "traverse",
        destination: { key: "the-page-before" },
        ...over,
      });
    const browser = Object.assign(new EventTarget(), { traverseTo: vi.fn() });

    beforeEach(() => {
      browser.traverseTo.mockReset();
      vi.stubGlobal("navigation", browser);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("asks, and goes back only when told to", () => {
      const { result } = renderHook(() => useLeaveGuard(true));
      act(() => {
        expect(browser.dispatchEvent(back())).toBe(false);
      });
      expect(result.current.asking).toBe(true);
      expect(browser.traverseTo).not.toHaveBeenCalled();

      act(() => {
        result.current.confirm();
      });
      expect(browser.traverseTo).toHaveBeenCalledWith("the-page-before");
      // The browser asks about this one too, and it was already answered.
      expect(browser.dispatchEvent(back())).toBe(true);
    });

    it("leaves every other navigation, and a page with nothing unsaved, alone", () => {
      const { result, rerender } = renderHook(({ dirty }) => useLeaveGuard(dirty), {
        initialProps: { dirty: true },
      });
      expect(browser.dispatchEvent(back({ navigationType: "push" }))).toBe(true);
      rerender({ dirty: false });
      expect(browser.dispatchEvent(back())).toBe(true);
      expect(result.current.asking).toBe(false);
    });
  });

  it("goes straight ahead when nothing is unsaved", () => {
    const run = vi.fn();
    const { result } = renderHook(() => useLeaveGuard(false));
    act(() => {
      result.current.guard(run);
    });
    expect(run).toHaveBeenCalled();
    expect(result.current.asking).toBe(false);
  });
});
