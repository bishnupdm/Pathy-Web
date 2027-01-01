import {
  Building2,
  ClipboardPen,
  FileCheck2,
  FlaskConical,
  ImageIcon,
  PenLine,
  ReceiptText,
  Stethoscope,
  Tag,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { QUICK_BILL_HREF } from "@/components/shell/quick-bill";

/** `GET /dashboard/getting-started`. A step that is missing does not apply here. */
export type Progress = Partial<Record<StepKey, boolean>>;

export type StepKey =
  | "details"
  | "logo"
  | "signatory"
  | "tests"
  | "prices"
  | "doctor"
  | "team"
  | "firstCase"
  | "payment"
  | "results"
  | "report";

export interface Step {
  key: StepKey;
  icon: LucideIcon;
  title: string;
  why: string;
  /** What to press, in order, in the words on the screens themselves. */
  how: readonly string[];
  action: string;
  href: string;
  /** What the screen asks for. Without it the step is read, not opened. */
  permission: string;
}

/**
 * The guide — docs/UI_IMPLEMENTATION_PLAN.md §BD.
 *
 * In the order the work goes: nothing here needs a step below it. A button
 * renamed on one of these screens is renamed here too.
 */
export const PARTS: readonly { title: string; about: string; steps: readonly Step[] }[] = [
  {
    title: "Set up your laboratory",
    about: "Once, before you open.",
    steps: [
      {
        key: "details",
        icon: Building2,
        title: "Add your lab's details",
        why: "Your address and phone number are printed on every bill and report.",
        how: [
          "Open Lab account and press Edit.",
          "Fill in your phone number, email and address.",
          "Press Save.",
        ],
        action: "Open Lab account",
        href: "/settings/account",
        permission: "tenant:manage",
      },
      {
        key: "logo",
        icon: ImageIcon,
        title: "Add your logo",
        why: "It goes at the top of your reports, bills and receipts.",
        how: [
          "Open the report template and find Logo.",
          "Choose a picture of your logo. The preview shows how it will print.",
          "Press Save.",
        ],
        action: "Open the report template",
        href: "/settings/document-templates/report",
        permission: "tenant:manage",
      },
      {
        key: "signatory",
        icon: PenLine,
        title: "Add who signs your reports",
        why: "Their name, qualification and signature are printed under the results.",
        how: [
          "Open the report template and find Signatures.",
          "Press Add a signatory and fill in their name and qualification.",
          "Add a picture of their signature if you have one, and save.",
        ],
        action: "Open the report template",
        href: "/settings/document-templates/report",
        permission: "branch:manage",
      },
      {
        key: "tests",
        icon: FlaskConical,
        title: "Add your tests",
        why: "A bill is made by choosing from this list, at the prices you set here.",
        how: [
          "For one test, press New test and give it a name, code, department and price.",
          "On its Parameters tab, press Add parameter for each value you report.",
          "For many tests, press Bulk import and choose a file instead.",
        ],
        action: "Open Tests",
        href: "/master-data/tests",
        permission: "masterdata:manage",
      },
      {
        key: "prices",
        icon: Tag,
        title: "Check your tests and prices",
        why: "A test priced at 0.00 is billed at nothing, and one with no specimen type cannot be ordered.",
        how: [
          "Open Tests. Under Show, Needs attention lists the ones with no price or no specimen.",
          "Press a test, then Edit, and fill in what is missing.",
          "On its Parameters tab, check the normal ranges. They depend on your machine and method.",
          "Under Show, choose Active to read down all your prices. Retire any test you do not offer.",
        ],
        action: "Open Tests",
        href: "/master-data/tests?show=ATTENTION",
        permission: "masterdata:manage",
      },
      {
        key: "doctor",
        icon: Stethoscope,
        title: "Add a referring doctor",
        why: "You can then choose who sent a patient, and see how much each doctor sends.",
        how: [
          "Open Doctors and press New doctor.",
          "Fill in their name and phone number, and save.",
        ],
        action: "Open Doctors",
        href: "/master-data/doctors",
        permission: "doctor:manage",
      },
      {
        key: "team",
        icon: UsersRound,
        title: "Add your team",
        why: "Everybody signs in as themselves, so you can see who did what.",
        how: [
          "Open Members and press Add member.",
          "Fill in their email, name and a password, and choose their branch.",
          "In the list, press Configure beside their name and choose what they may do.",
        ],
        action: "Open Members",
        href: "/settings/members",
        permission: "user:manage",
      },
    ],
  },
  {
    title: "See your first patient through",
    about: "From the counter to a finished report.",
    steps: [
      {
        key: "firstCase",
        icon: ReceiptText,
        title: "Make your first bill",
        why: "One screen registers the patient, orders their tests and makes the bill.",
        how: [
          "Open Quick Bill and type the patient's mobile number and name.",
          "Search for their tests and add them.",
          "Press Create bill.",
        ],
        action: "Open Quick Bill",
        href: QUICK_BILL_HREF,
        permission: "billing:create",
      },
      {
        key: "payment",
        icon: Wallet,
        title: "Take a payment",
        why: "The balance and your day's collection are worked out from it.",
        how: [
          "If they pay at once, type the amount under Payment in Quick Bill.",
          "If they pay later, open their bill from Bills and press Record payment.",
        ],
        action: "Open Bills",
        href: "/bills",
        permission: "payment:create",
      },
      {
        key: "results",
        icon: ClipboardPen,
        title: "Enter the results",
        why: "High and low values are marked for you, from the ranges on each test.",
        how: [
          "Open Reports and find the patient.",
          "Press Enter results and type each value.",
          "Press Save draft to finish later, or submit when they are complete.",
        ],
        action: "Open Reports",
        href: "/report-register",
        permission: "result:enter",
      },
      {
        key: "report",
        icon: FileCheck2,
        title: "Release the report",
        why: "A released report is final, and ready to print or send to the patient.",
        how: [
          "In Reports, press Generate beside the patient.",
          "Read the report through.",
          "Press Release report.",
        ],
        action: "Open Reports",
        href: "/report-register",
        permission: "report:release",
      },
    ],
  },
];

/** Whole per cent, and 100 only when nothing is left. */
export function percentDone(done: number, of: number): number {
  return of === 0 ? 0 : Math.floor((done / of) * 100);
}
