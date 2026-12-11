"use client";

/**
 * The three stages of the registration workspace —
 * docs/UI_IMPLEMENTATION_PLAN.md §S.6.1, Phase UI-13, merged in UI-13.1 and
 * UI-13.3.
 *
 * ## Three, having been five
 *
 * **Patient and Visit** were steps ① and ②: finding a patient and opening
 * their attendance is one thing a receptionist does, and the second step
 * asked nothing the first could not have asked while charging a tab switch
 * and a drawer for it. The visit is created by continuing from the merged
 * stage.
 *
 * **Specimens and Payment** were steps ④ and ⑤, and both were views of a
 * placed order: which tubes it needs, and what it costs. They are now
 * sections of **Review & Confirm**, which is also where the order is placed
 * — so the screen that asks "is this right?" is the screen that answers
 * "here is what happened", and a receptionist sees the tubes and the invoice
 * in one place with the patient still at the counter.
 *
 * Every request is unchanged and still strictly ordered: patient, visit,
 * order, invoice, payment, each with the body its standalone screen sends.
 * Merging screens merged no entity.
 *
 * ## A stage is gated twice, for two different reasons
 *
 * - **Permission** decides whether the stage exists for this caller at all.
 *   A receptionist without `billing:create` sees three stages, not a broken
 *   fourth (acceptance 4). This is rendering only: every request the stage
 *   makes is re-checked by the server.
 * - **A prerequisite** decides whether it can be opened *yet*. Not a wizard
 *   gate — somebody may go back to ① whenever they like — but ② cannot be
 *   reached without a visit, because the server would refuse the order
 *   (§S.6.1).
 *
 * The two are deliberately separate: a stage the caller may never use is
 * absent, and a stage they will use shortly is present and disabled. Hiding
 * the second kind would make the shape of the work invisible until it
 * happened.
 */
export type StepId = "patient" | "tests" | "review";

/**
 * What must already exist before a stage can be opened.
 *
 * `order-or-selection` is the review's: it is reachable once there is
 * something to review, which before the order is placed is a selection held
 * in the browser and afterwards is the order itself. Those are the two states
 * the screen has, and it must be reachable in both.
 */
export type Prerequisite = "none" | "patient" | "visit" | "order" | "order-or-selection";

export interface RegistrationStep {
  id: StepId;
  /** Numbered, because the rail is also the shape of the task. */
  label: string;
  /** Codes this caller must hold — **all** of them — for the stage to exist. */
  permissions: readonly string[];
  /**
   * An "and also one of these", for a stage whose audience a single code
   * cannot describe. Stage ③ can be sourced two ways and needs either.
   */
  anyOf?: readonly string[];
  requires: Prerequisite;
}

export const REGISTRATION_STEPS: readonly RegistrationStep[] = [
  {
    id: "patient",
    label: "1. Patient & Visit",
    // Finding the patient is the common path; registering a new one needs
    // `patient:create` and the stage says so where the action would be, and
    // opening the visit needs `visit:create`, which gates that section and
    // the stage's primary action rather than the stage itself. Somebody who
    // may only *read* patients still has a use for the search.
    permissions: ["patient:read"],
    requires: "none",
  },
  {
    id: "tests",
    label: "2. Tests",
    permissions: ["order:create"],
    requires: "visit",
  },
  {
    id: "review",
    label: "3. Review & Confirm",
    permissions: [],
    // Two audiences, and a single code describes neither: placing the order
    // is `order:create`, and billing one that is already placed is
    // `billing:create` — which is how somebody at a billing desk reaches a
    // registration from a link. Every section inside is gated on its own
    // grant: the tubes on `sample:read` or `masterdata:read`, the invoice on
    // `billing:create`, the money on `payment:create`.
    anyOf: ["order:create", "billing:create"],
    requires: "order-or-selection",
  },
];

/**
 * Step names earlier builds put in the URL, mapped to the stage that now
 * does that work.
 *
 * `?step=visit` is in links people have already shared and in browser
 * histories; it has to keep resolving to where the visit is opened rather
 * than silently falling back to wherever the work happens to stand. This is
 * the whole of the migration — the record ids in the URL are unchanged, so a
 * resumed registration is the same registration.
 */
const SUPERSEDED: Record<string, StepId> = {
  visit: "patient",
  specimens: "review",
  payment: "review",
};

/**
 * What the URL is asking for, in today's vocabulary.
 *
 * Anything unrecognised is left alone and refused by `resolveStep` below: a
 * query string is user input, and inventing a meaning for it would be worse
 * than landing on the work's real position.
 */
export function canonicalStep(requested: string | null): string | null {
  if (requested === null) return null;
  return SUPERSEDED[requested] ?? requested;
}

/**
 * What the workspace has so far.
 *
 * Only presence matters here, so the records are typed as "an object or
 * nothing" rather than by their shape: this module decides what is
 * reachable, not what anything says.
 */
export interface WorkspaceEntities {
  patient: object | null;
  visit: object | null;
  order: object | null;
  /**
   * Whether anything has been chosen for an order that does not exist yet.
   *
   * A boolean rather than the lines themselves, for the same reason the
   * records above are `object | null`: this module decides what is reachable,
   * not what anything says. It is what makes the review openable before the
   * order is placed — and, being memory and not a record, what makes a
   * reload land back on the catalogue rather than on an empty review.
   */
  hasSelection: boolean;
}

export function isStepVisible(
  step: RegistrationStep,
  can: (permission: string) => boolean,
): boolean {
  if (!step.permissions.every((code) => can(code))) return false;
  if (step.anyOf === undefined) return true;
  return step.anyOf.some((code) => can(code));
}

/** Whether what exists satisfies this stage's prerequisite. */
export function isStepReachable(step: RegistrationStep, have: WorkspaceEntities): boolean {
  switch (step.requires) {
    case "none":
      return true;
    case "patient":
      return have.patient !== null;
    case "visit":
      return have.visit !== null;
    case "order":
      return have.order !== null;
    case "order-or-selection":
      return have.order !== null || have.hasSelection;
  }
}

export function visibleSteps(can: (permission: string) => boolean): RegistrationStep[] {
  return REGISTRATION_STEPS.filter((step) => isStepVisible(step, can));
}

/**
 * The stage to show, given what the URL asked for and what exists.
 *
 * A URL may name a stage this caller cannot see or cannot reach yet — it is a
 * query string, which is user input like any other, and a shared link
 * outlives the state it was shared from. It may also name one of the three
 * step names earlier builds wrote, which `canonicalStep` translates. Either
 * way the answer is the **last stage that is both visible and reachable**,
 * which is where the work actually stands, rather than an error or an empty
 * panel.
 */
export function resolveStep(
  requested: string | null,
  can: (permission: string) => boolean,
  have: WorkspaceEntities,
): StepId {
  const available = visibleSteps(can).filter((step) => isStepReachable(step, have));

  const asked = available.find((step) => step.id === canonicalStep(requested));
  if (asked) return asked.id;

  return available.at(-1)?.id ?? "patient";
}
