"use client";

/**
 * The five steps of the registration workspace —
 * docs/UI_IMPLEMENTATION_PLAN.md §S.6.1, Phase UI-13.
 *
 * ## Five, not four
 *
 * The brief's "review specimen requirements" is step ④, and it is
 * **read-only and derived**: specimens are planned by the server when the
 * order is written and are never created by hand (docs/PHASES.md §16). It
 * also must not imply a collection-instruction field, because none exists
 * (B-6).
 *
 * ## A step is gated twice, for two different reasons
 *
 * - **Permission** decides whether the step exists for this caller at all.
 *   A receptionist without `billing:create` sees four steps, not a broken
 *   fifth (acceptance 4). This is rendering only: every request the step
 *   makes is re-checked by the server.
 * - **A prerequisite** decides whether it can be opened *yet*. Not a wizard
 *   gate — somebody may go back to ① whenever they like — but ③ cannot be
 *   reached without a visit, because the server would refuse the order
 *   (§S.6.1).
 *
 * The two are deliberately separate: a step the caller may never use is
 * absent, and a step they will use shortly is present and disabled. Hiding
 * the second kind would make the shape of the work invisible until it
 * happened.
 */
export type StepId = "patient" | "visit" | "tests" | "specimens" | "payment";

/** What must already exist before a step can be opened. */
export type Prerequisite = "none" | "patient" | "visit" | "order";

export interface RegistrationStep {
  id: StepId;
  /** Numbered, because the rail is also the shape of the task. */
  label: string;
  /** Codes this caller must hold — **all** of them — for the step to exist. */
  permissions: readonly string[];
  /**
   * An "and also one of these", for a step whose audience a single code
   * cannot describe. Step ④ can be sourced two ways and needs either.
   */
  anyOf?: readonly string[];
  requires: Prerequisite;
}

export const REGISTRATION_STEPS: readonly RegistrationStep[] = [
  {
    id: "patient",
    label: "1. Patient",
    // Finding the patient is the common path; registering a new one needs
    // `patient:create` and the step says so where the action would be.
    permissions: ["patient:read"],
    requires: "none",
  },
  {
    id: "visit",
    label: "2. Visit",
    permissions: ["visit:create"],
    requires: "patient",
  },
  {
    id: "tests",
    label: "3. Tests",
    permissions: ["order:create"],
    requires: "visit",
  },
  {
    id: "specimens",
    label: "4. Specimens",
    permissions: [],
    // The real tubes come from `GET /orders/:id/samples` (`sample:read`);
    // without that grant the plan is derived from the test catalogue
    // (`masterdata:read`). Either answers the step, and the default
    // Receptionist role holds only the second.
    anyOf: ["sample:read", "masterdata:read"],
    requires: "order",
  },
  {
    id: "payment",
    label: "5. Payment",
    // Raising the invoice is `billing:create`; recording the money is
    // `payment:create` and is checked on the action, not on the step — an
    // invoice is worth raising even by somebody who cannot take payment.
    permissions: ["billing:create"],
    requires: "order",
  },
];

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
}

export function isStepVisible(
  step: RegistrationStep,
  can: (permission: string) => boolean,
): boolean {
  if (!step.permissions.every((code) => can(code))) return false;
  if (step.anyOf === undefined) return true;
  return step.anyOf.some((code) => can(code));
}

/** Whether what exists satisfies this step's prerequisite. */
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
  }
}

export function visibleSteps(can: (permission: string) => boolean): RegistrationStep[] {
  return REGISTRATION_STEPS.filter((step) => isStepVisible(step, can));
}

/**
 * The step to show, given what the URL asked for and what exists.
 *
 * A URL may name a step this caller cannot see or cannot reach yet — it is
 * a query string, which is user input like any other, and a shared link
 * outlives the state it was shared from. Either way the answer is the
 * **last step that is both visible and reachable**, which is where the work
 * actually stands, rather than an error or an empty panel.
 */
export function resolveStep(
  requested: string | null,
  can: (permission: string) => boolean,
  have: WorkspaceEntities,
): StepId {
  const available = visibleSteps(can).filter((step) => isStepReachable(step, have));

  const asked = available.find((step) => step.id === requested);
  if (asked) return asked.id;

  return available.at(-1)?.id ?? "patient";
}
