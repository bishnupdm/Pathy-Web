import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandLockup } from "@/components/shell/brand-lockup";
import { appConfig } from "@/config/app";
import { code128bBars, code128bModuleCount, QUIET_ZONE_MODULES } from "@/lib/barcode";

/**
 * The screens in front of the app: signing in, signing up, and getting a
 * password back.
 */
export function SignInFrame({
  title,
  description,
  otherWay,
  children,
}: {
  title: string;
  description: string;
  /** For somebody who opened the wrong one of signing in and signing up. */
  otherWay?: { question: string; label: string; href: string };
  children: ReactNode;
}) {
  return (
    <main className="sign-in-palette flex min-h-dvh flex-col bg-surface desktop:flex-row desktop:p-md">
      <BrandPanel />

      {/* On a phone this is a sheet laid over the foot of the brand band. */}
      <div className="relative -mt-xl flex flex-1 flex-col items-center rounded-t-xl bg-surface px-xl pt-huge pb-xl desktop:mt-0 desktop:pt-xl desktop:pb-md">
        <div className="w-full max-w-[400px] desktop:my-auto">
          <h1 className="text-display text-balance text-ink">{title}</h1>
          <p className="mt-sm text-prose text-ink-secondary">{description}</p>

          {children}

          {otherWay ? (
            <p className="mt-xxl text-center text-body text-ink-secondary">
              {otherWay.question}{" "}
              <Link
                href={otherWay.href}
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                {otherWay.label}
              </Link>
            </p>
          ) : null}
        </div>

        <p className="mt-auto flex flex-wrap justify-center gap-x-lg pt-xxxl text-caption text-ink-secondary desktop:mt-0">
          <span>
            &copy; {new Date().getFullYear()} {appConfig.name}
          </span>
          <Link href="/pricing" className="underline-offset-2 hover:text-ink hover:underline">
            Plans and prices
          </Link>
        </p>
      </div>
    </main>
  );
}

/** The column every form on these screens is laid out in. */
export const SIGN_IN_FORM = "mt-xxxl flex flex-col gap-xl";

/**
 * The fields of one form as one ruled block, each with its label inside its own
 * row (`.sign-in-fields`, `globals.css`). The fields are the ordinary ones.
 */
export function SignInFields({ children }: { children: ReactNode }) {
  return <div className="sign-in-fields">{children}</div>;
}

/** The one button that sends the form. */
export const SIGN_IN_SUBMIT = "min-h-[52px] w-full";

/**
 * The brand half of the screen, on the rail's surface in this screen's palette: a band
 * with the logo on a phone, and the inset panel with the artwork on a desktop.
 */
function BrandPanel() {
  return (
    <div className="bg-sidebar-gradient flex flex-col px-xl pt-xxl pb-section text-sidebar-ink desktop:w-[52%] desktop:max-w-[860px] desktop:overflow-hidden desktop:rounded-xl desktop:p-huge">
      <BrandLockup wordmark />

      <div className="hidden flex-1 flex-col desktop:flex">
        <div className="flex flex-1 items-center justify-center py-xl [@media(max-height:690px)]:hidden">
          <SampleReport />
        </div>

        <p className="mt-auto max-w-[16ch] text-display">From specimen to signed report</p>
        <p className="mt-md max-w-[48ch] text-prose text-balance">
          Registration, collection, results and billing for your laboratory, in one place.
        </p>
      </div>
    </div>
  );
}

/**
 * Invented figures, for artwork only — no patient and no laboratory. `at` is
 * where the value falls on a track whose middle 60% is the reference range.
 */
const SAMPLE_RESULTS = [
  { name: "Haemoglobin", value: "14.2", unit: "g/dL", range: "13.0–17.0", at: 38, high: false },
  { name: "White cells", value: "11.8", unit: "10⁹/L", range: "4.0–11.0", at: 87, high: true },
  { name: "Platelets", value: "264", unit: "10⁹/L", range: "150–410", at: 46, high: false },
  { name: "MCV", value: "88", unit: "fL", range: "80–100", at: 44, high: false },
];

const SAMPLE_CODE = "S-000482";
const SAMPLE_BARS = code128bBars(SAMPLE_CODE);

/**
 * What the product makes: a specimen label, and the report it became.
 *
 * Hidden from assistive technology, which would otherwise read four results
 * belonging to nobody before reaching the sign-in form.
 */
function SampleReport() {
  return (
    <div aria-hidden="true" className="relative w-full max-w-[500px] pb-xxxl select-none">
      {/* The sheet underneath: this is one report of many. */}
      <div className="absolute inset-x-0 top-0 bottom-xxxl rotate-3 rounded-xl bg-surface/20" />
      <div className="relative rounded-xl bg-surface p-xxl pb-section text-ink shadow-dialog">
        <div className="flex items-start justify-between gap-md">
          <div>
            <p className="text-card-title">Complete blood count</p>
            <p className="mt-xs text-caption text-ink-muted">Sample report</p>
          </div>
          <span className="flex items-center gap-xs rounded-pill bg-success-soft px-md py-xs text-caption font-semibold text-success">
            <Check className="size-3" />
            Verified
          </span>
        </div>

        <div className="mt-lg flex flex-col">
          {SAMPLE_RESULTS.map((result) => (
            <div
              key={result.name}
              className="grid grid-cols-[1fr_auto_38%] items-center gap-lg border-t border-border py-md"
            >
              <span className="text-small">{result.name}</span>
              <span className="text-right whitespace-nowrap tabular-nums">
                <span className={`text-body font-semibold ${result.high ? "text-error" : ""}`}>
                  {result.value}
                </span>{" "}
                <span className="text-caption text-ink-muted">{result.unit}</span>
              </span>
              <span>
                <span className="relative block h-[6px] rounded-pill bg-surface-subtle">
                  <span className="absolute inset-y-0 right-[20%] left-[20%] rounded-pill bg-primary-soft" />
                  <span
                    className={`absolute top-1/2 size-[12px] -translate-1/2 rounded-pill border-2 border-surface ${result.high ? "bg-error" : "bg-primary"}`}
                    style={{
                      left: `${String(result.at)}%`,
                    }}
                  />
                </span>
                <span className="mt-xs block text-center text-caption text-ink-muted tabular-nums">
                  {result.range}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute bottom-0 -left-md w-[196px] -rotate-3 rounded-md bg-surface p-md text-ink shadow-dialog">
        <svg
          viewBox={`${String(QUIET_ZONE_MODULES)} 0 ${String(code128bModuleCount(SAMPLE_CODE) - QUIET_ZONE_MODULES * 2)} 1`}
          preserveAspectRatio="none"
          className="h-[34px] w-full fill-ink"
        >
          {SAMPLE_BARS.map((bar) => (
            <rect key={bar.offset} x={bar.offset} y={0} width={bar.width} height={1} />
          ))}
        </svg>
        <div className="mt-sm flex justify-between text-caption">
          <span className="font-semibold tabular-nums">{SAMPLE_CODE}</span>
          <span className="text-ink-muted">Whole blood</span>
        </div>
      </div>
    </div>
  );
}

/** The quiet way on, under a form. */
export const SIGN_IN_LINK =
  "self-center text-small font-medium text-primary underline-offset-2 hover:underline";
