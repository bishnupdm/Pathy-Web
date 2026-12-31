"use client";

import { Children } from "react";
import type { ReactNode } from "react";

import { useAuth } from "@/lib/auth-context";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { StickyBar } from "@/components/ui/sticky-bar";
import { patientName } from "@/features/patients/types";
import { SheetTests } from "./sheet-tests";
import { submitWording } from "./types";
import type { SheetHeader as Header } from "./types";

/** What an entry screen's two buttons need to know. The screen owns the draft. */
export interface SheetEntry {
  /** What is being sent, if anything is. Both buttons wait for it. */
  busy: string | null;
  /** Off while something typed cannot be saved. */
  canSave?: boolean;
  /** Off until there is something to state. */
  canSubmit: boolean;
  onSend: (action: "save" | "submit") => void;
}

/**
 * The head of every result screen, whatever discipline it reports in —
 * docs/DESIGN.md §33, §35.
 *
 * §33 opens with patient, order and test, and that is not decoration: the
 * single worst outcome any of these screens can produce is a correct
 * finding filed against the wrong person. So this is one component rather
 * than three, and the three disciplines cannot drift into saying different
 * things above their grids.
 *
 * ## What it stopped saying, and where those things went
 *
 * It used to be a `PageHeader` with a pinned strip of facts beneath it, and
 * both were **removed by explicit instruction on 2026-12-22** once the
 * sidebar carried what they held (docs/UI_IMPLEMENTATION_PLAN.md §Z.5,
 * §Z.6). Between the strip, the title, the badge, the patient line and the
 * breadcrumb, the test name was on the screen three times and the patient
 * twice, with the grid pushed that far down every sheet.
 *
 * Each of those facts is now said once:
 *
 * | Fact | Where it is said |
 * | --- | --- |
 * | Patient, age, sex, phone, blood group | `SheetContext`, the sidebar |
 * | Registration number | The middle crumb |
 * | Specimen and when it was drawn | `SheetContext` |
 * | Test name, status, method | `SheetDocumentHead`, over the grid |
 * | The registration's other tests | `SheetTests`, below |
 *
 * What is left here is the **breadcrumb**, a **visually hidden `h1`**, the
 * **two buttons**, and the row of sibling tests. The hidden heading is not
 * optional furniture: a page with no level-one heading is a page a screen
 * reader cannot announce, and the last crumb is a crumb rather than a heading —
 * the same thing §T.11 kept when the bill's header block went.
 *
 * ## The buttons are up here, and stay
 *
 * `Save draft` and submit are at the top right, as on every other screen —
 * asked for directly, 2026-12-31 (§Z.7). They were in a bar at the foot. A panel
 * of twenty parameters is longer than any screen, so the bar is pinned: the last
 * value typed is saved without scrolling back. What went wrong, and why submit
 * is off, is said under them, so it is seen from anywhere on the sheet too.
 *
 * On a phone the breadcrumb takes three lines, so there it scrolls away and the
 * row of buttons is what stays. That is the two bars, one inside the other: at
 * any width one of them is `contents`, which is no box at all.
 *
 * ## It is headed by the register, not by Orders
 *
 * The crumbs read `Reports › ORD-… › Liver Panel` and used to read
 * `Orders › …`. Two things were wrong with that. The order screens are
 * being withdrawn from the operational path
 * (`docs/UI_IMPLEMENTATION_PLAN.md` §V), so the first crumb pointed at a
 * rail entry that is not there; and a technologist reaches this sheet from
 * the reporting register or the laboratory queue, so `Orders` named a
 * screen they had not been on. A breadcrumb that does not retrace the
 * journey is worse than none — it offers a way back to somewhere the
 * reader has never been.
 *
 * The middle crumb is the **registration**, and it goes to the register
 * narrowed to that one row rather than to the order. The registration
 * number is the thing printed on the bill and spoken at the counter; the
 * order screen is an implementation of it.
 */
export function SheetHeaderPanel({
  sheet,
  title,
  entry = null,
  children,
}: {
  sheet: Header;
  title?: string;
  /** Null where there is nothing to enter: the sheet is closed, or signed. */
  entry?: SheetEntry | null;
  /** What is said under the buttons: a refusal, or why one of them is off. */
  children?: ReactNode;
}) {
  const { can } = useAuth();
  const { orderItem } = sheet;
  const test = title ?? orderItem.test?.name ?? "Results";

  const entering = can("result:enter") ? entry : null;
  const said = Children.toArray(children);

  return (
    <>
      {/* Out through `main`'s own padding, so nothing shows above it or beside
          it as the sheet goes under. `sheet-header` is what tells `main` to keep
          clear of it (`globals.css`). */}
      <StickyBar className="sheet-header -top-xl! -mx-xxl -mt-xl flex flex-wrap items-center justify-between gap-x-lg gap-y-sm border-b border-border bg-canvas px-xxl pt-xl pb-md max-tablet:contents">
        <Breadcrumbs
          crumbs={[
            { label: "Reports", href: "/report-register" },
            {
              label: orderItem.order.orderNumber,
              // The register narrowed to this registration — its own search
              // matches an order number. A link back to a list of one is a
              // link back to where the reader came from.
              href: `/report-register?search=${encodeURIComponent(orderItem.order.orderNumber)}`,
            },
            { label: test },
          ]}
        />

        {/* Announced, never drawn. It names the three things §33 opens with,
            because a screen reader's first statement about this page should
            not be narrower than the one a sighted reader gets from the
            heading, the crumb and the sidebar together. */}
        <h1 className="sr-only-label">
          {[test, orderItem.order.orderNumber, patient(sheet)].filter(Boolean).join(" · ")}
        </h1>

        {entering !== null || said.length > 0 ? (
          <StickyBar className="-top-xl! -mx-xxl -mt-md flex flex-col gap-sm border-b border-border bg-canvas px-xxl py-md tablet:contents">
            {entering === null ? null : (
              <div className="ml-auto flex flex-wrap items-center justify-end gap-sm">
                <Button
                  type="button"
                  loading={entering.busy === "save"}
                  loadingLabel="Saving…"
                  disabled={entering.busy !== null || entering.canSave === false}
                  onClick={() => entering.onSend("save")}
                >
                  Save draft
                </Button>

                {can("result:submit") ? (
                  <Button
                    type="button"
                    variant="primary"
                    loading={entering.busy === "submit"}
                    loadingLabel="Submitting…"
                    disabled={
                      entering.busy !== null || entering.canSave === false || !entering.canSubmit
                    }
                    onClick={() => entering.onSend("submit")}
                  >
                    {submitWording(sheet).action}
                  </Button>
                ) : null}
              </div>
            )}

            {said.length > 0 ? <div className="flex w-full flex-col gap-sm">{said}</div> : null}
          </StickyBar>
        ) : null}
      </StickyBar>

      {/* The registration's other tests, so moving between them does not go
          through a screen that is no longer in the rail. Renders nothing on
          a single-test registration, or without `order:read`. */}
      <SheetTests orderId={orderItem.orderId} current={orderItem.id} />
    </>
  );
}

/** `Devtosh Maity · P-2026-000008`, or nothing where no patient was sent. */
function patient(sheet: Header): string {
  const record = sheet.orderItem.order.patient;
  if (!record) return "";

  return [patientName(record), record.patientCode].filter(Boolean).join(" · ");
}
