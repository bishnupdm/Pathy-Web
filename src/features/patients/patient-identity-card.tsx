import type { ReactNode } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";

import { IconAction } from "@/components/ui/icon-link";
import { Surface } from "@/components/ui/surface";
import { formatDate, formatPhone } from "@/lib/format";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { ageSex, knownBirthDate, patientName } from "./types";
import type { Patient } from "./types";

export interface PatientFact {
  label: string;
  value: ReactNode;
}

/**
 * Who this is, once.
 *
 * The patient page's only heading: the name used to be in the breadcrumb, the title
 * and here. A detail nobody recorded is left out rather than shown as a dash.
 */
export function PatientIdentityCard({
  patient,
  dueAmount,
  onEdit,
  actions,
  href,
  about,
}: {
  patient: Patient;
  /** Absent for a caller who may not read bills. */
  dueAmount?: string;
  /** Absent for a caller who may not. It sits on the name, being about the record. */
  onEdit?: () => void;
  /** What starts work for this patient; the main one last. */
  actions?: ReactNode;
  /**
   * The patient's own page, on a page about something else. The name is then
   * a link and no longer the heading of the page.
   */
  href?: string;
  /** What that page has to say beside the name, in place of the record. */
  about?: readonly PatientFact[];
}) {
  const born = knownBirthDate(patient);
  const facts: readonly PatientFact[] = about ?? [
    ...(born === null
      ? []
      : [
          {
            label: "Date of birth",
            value: formatDate(born),
          },
        ]),
    ...(patient.bloodGroup ? [{ label: "Blood group", value: patient.bloodGroup }] : []),
    ...(patient.email
      ? [
          {
            label: "Email",
            value: (
              <a href={`mailto:${patient.email}`} className="hover:text-primary hover:underline">
                {patient.email}
              </a>
            ),
          },
        ]
      : []),
    ...(patient.address ? [{ label: "Address", value: patient.address }] : []),
  ];

  const owes = dueAmount !== undefined && toMinorUnits(dueAmount) > 0n;

  return (
    <Surface as="section" aria-label="Patient" padding="md" className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center justify-between gap-lg">
        <div className="flex min-w-0 items-center gap-md">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-section-title font-semibold text-primary"
          >
            {patient.firstName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-sm">
              {href === undefined ? (
                <h1 className="min-w-0 text-section-title font-semibold break-words text-ink">
                  {patientName(patient)}
                </h1>
              ) : (
                <h2 className="min-w-0 text-section-title font-semibold break-words text-ink">
                  <Link href={href} className="hover:text-primary hover:underline">
                    {patientName(patient)}
                  </Link>
                </h2>
              )}
              {onEdit ? (
                <IconAction
                  label="Edit patient"
                  icon={<Pencil aria-hidden="true" className="size-4" />}
                  onClick={onEdit}
                />
              ) : null}
            </div>
            <p className="flex flex-wrap gap-x-sm text-body text-ink-secondary" data-numeric>
              <span>{ageSex(patient)}</span>
              {patient.phone ? (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`tel:${patient.phone}`}
                    className="hover:text-primary hover:underline"
                    aria-label={`Call ${patient.phone}`}
                  >
                    {formatPhone(patient.phone)}
                  </a>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{patient.patientCode}</span>
            </p>
          </div>
        </div>
        {/* Equal halves on a phone, where they sit under the name. */}
        {actions ? (
          <div className="flex gap-sm max-tablet:w-full max-tablet:*:flex-1">{actions}</div>
        ) : null}
      </div>

      {facts.length === 0 && !owes ? null : (
        <dl className="flex flex-wrap gap-x-xxl gap-y-md border-t border-border pt-lg">
          {owes ? (
            <div className="max-tablet:basis-full tablet:order-last tablet:ml-auto tablet:text-right">
              <dt className="text-caption text-ink-muted">Amount due</dt>
              <dd className="text-section-title font-semibold text-amount-due" data-numeric>
                {formatMoney(dueAmount)}
              </dd>
            </div>
          ) : null}
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-caption text-ink-muted">{fact.label}</dt>
              <dd className="text-small break-words text-ink" data-numeric>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Surface>
  );
}
