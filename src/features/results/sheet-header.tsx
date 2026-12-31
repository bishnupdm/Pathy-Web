"use client";

import { Children } from "react";
import type { ReactNode } from "react";

import { useAuth } from "@/lib/auth-context";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { StickyBar } from "@/components/ui/sticky-bar";
import { useNudge } from "@/components/ui/use-nudge";
import { patientName } from "@/features/patients/types";
import { nextTest, useCaseTests } from "./case-tests";
import { LeaveSheet } from "./leave-sheet";
import { SheetReport } from "./sheet-report";
import { NextTest } from "./sheet-tests";
import { submitWording } from "./types";
import type { SheetHeader as Header, SignedOff } from "./types";

/** What an entry screen's two buttons need to know. The screen owns the draft. */
export interface SheetEntry {
  /** What is being sent, if anything is. Both buttons wait for it. */
  busy: string | null;
  /** Off while something typed cannot be saved. */
  canSave?: boolean;
  /** Off until there is something to state. */
  canSubmit: boolean;
  /** Everything the sheet asks for is filled in, so submitting is what is left. */
  complete: boolean;
  /** Something typed is not saved, so leaving the sheet asks first. */
  changed: boolean;
  /** Whether the server took it. */
  onSend: (action: "save" | "submit") => Promise<boolean>;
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
 * | The registration's other tests | `SheetDocumentHead`, over the grid |
 *
 * What is left here is the **breadcrumb**, a **visually hidden `h1`** and the
 * **buttons**. The hidden heading is not optional furniture: a page with no level-one heading is a page a screen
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
 * Submit shakes when the last thing the sheet asks for is filled in, and every
 * few seconds after that (`useNudge`): by then the eye is at the foot of the
 * grid, and not everybody knows what comes next.
 *
 * Once everything is signed the same place offers what comes next: the case's next
 * test while it has one (`NextTest`, §Z.11), then release the report and print it
 * (`SheetReport`, §Z.8).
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
  signed = null,
  onReleased,
  children,
}: {
  sheet: Header;
  title?: string;
  /** Null where there is nothing to enter: the sheet is closed, or signed. */
  entry?: SheetEntry | null;
  /** Set once it is signed: with nothing to enter, the case's report comes next. */
  signed?: SignedOff | null;
  /** The case's report was released from here, and this sheet's values with it. */
  onReleased: () => void;
  /** What is said under the buttons: a refusal, or why one of them is off. */
  children?: ReactNode;
}) {
  const { can } = useAuth();
  const { orderItem } = sheet;
  const test = title ?? orderItem.test?.name ?? "Results";

  const entering = can("result:enter") ? entry : null;
  const reporting = entering === null && can("report:read") ? signed : null;
  const tests = useCaseTests(orderItem.orderId);
  const after =
    entry === null && signed !== null && can("result:enter") ? nextTest(tests, orderItem.id) : null;
  const next = after === null ? null : <NextTest test={after} />;
  const said = Children.toArray(children);
  const { buttonRef, shaking, onEnd } = useNudge<HTMLButtonElement>(
    entering !== null &&
      entering.complete &&
      entering.canSubmit &&
      entering.canSave !== false &&
      entering.busy === null &&
      // A refusal under the buttons is what to deal with first.
      said.length === 0,
  );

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

        {entering !== null || reporting !== null || next !== null || said.length > 0 ? (
          <StickyBar className="-top-xl! -mx-xxl -mt-md flex flex-col gap-sm border-b border-border bg-canvas px-xxl py-md empty:hidden tablet:contents">
            {entering === null ? null : (
              <div className="ml-auto flex flex-wrap items-center justify-end gap-sm">
                <Button
                  type="button"
                  loading={entering.busy === "save"}
                  loadingLabel="Saving…"
                  disabled={entering.busy !== null || entering.canSave === false}
                  onClick={() => void entering.onSend("save")}
                >
                  Save draft
                </Button>

                {can("result:submit") ? (
                  <Button
                    ref={buttonRef}
                    type="button"
                    variant="primary"
                    loading={entering.busy === "submit"}
                    loadingLabel="Submitting…"
                    disabled={
                      entering.busy !== null || entering.canSave === false || !entering.canSubmit
                    }
                    onClick={() => void entering.onSend("submit")}
                    className={shaking ? "nudge" : ""}
                    onAnimationEnd={onEnd}
                  >
                    {submitWording(sheet).action}
                  </Button>
                ) : null}
              </div>
            )}

            {reporting === null ? (
              next
            ) : (
              <SheetReport
                orderId={orderItem.orderId}
                test={test}
                signed={reporting}
                onReleased={onReleased}
                next={next}
              />
            )}

            {said.length > 0 ? <div className="flex w-full flex-col gap-sm">{said}</div> : null}
          </StickyBar>
        ) : null}
      </StickyBar>

      {entering === null ? null : <LeaveSheet entry={entering} test={test} />}
    </>
  );
}

/** `Devtosh Maity · P-2026-000008`, or nothing where no patient was sent. */
function patient(sheet: Header): string {
  const record = sheet.orderItem.order.patient;
  if (!record) return "";

  return [patientName(record), record.patientCode].filter(Boolean).join(" · ");
}
