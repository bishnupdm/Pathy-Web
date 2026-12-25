"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Lock, Mail } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { BrandLockup } from "@/components/shell/brand-lockup";
import { landingPath } from "@/components/shell/landing";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import { appConfig } from "@/config/app";
import { code128bBars, code128bModuleCount, QUIET_ZONE_MODULES } from "@/lib/barcode";

/**
 * Sign in.
 *
 * A brand panel beside the form, asked for directly on 2026-12-26
 * (docs/UI_IMPLEMENTATION_PLAN.md §AM). The form is still two fields and one
 * button: this is the first screen of a shift, used many times a day by the
 * same people, so nothing in the panel is something to read before signing
 * in, and below a desktop it shrinks to a band carrying the logo.
 *
 * The error is whatever the server said — always "Invalid email or
 * password", never anything that distinguishes an unknown address from a
 * wrong password (docs/API.md §9).
 *
 * ## Where a sign-in lands
 *
 * Wherever this session's permissions say (`landingPath`, docs/UI_UX.md
 * §4.2) — the dashboard for whoever may read it, otherwise the workspace
 * they work in all day. It used to be `/patients` for everybody, which for
 * a technician is a patient lookup and for a role without `patient:read`
 * is a refusal.
 *
 * **The redirect is an effect on `user`, not a line after `signIn`.** The
 * `can` in scope during a submission closes over the session that existed
 * before it — the one with no permissions — so deciding there would land
 * everybody on the fallback. Waiting for the new `user` to arrive is also
 * what already handles the other way in: a session recovered from the
 * refresh cookie.
 */
export default function LoginPage() {
  const { signIn, user, loading, can } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blank fields are named only once a sign-in has been tried.
  const [attempted, setAttempted] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Already signed in — either recovered from the refresh cookie, or just
  // now, by the submission below. `??` because a session with no screen at
  // all is sent to the dashboard, which is the one place that says so.
  useEffect(() => {
    if (!loading && user) router.replace(landingPath(can) ?? "/dashboard");
  }, [loading, user, can, router]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setAttempted(true);
    // Said beside the field rather than sent to be refused. Only blankness is
    // checked here: whether the pair is right is the server's to answer.
    if (!email.trim() || !password) {
      focusField(email.trim() ? "password" : "email");
      return;
    }
    setSubmitting(true);

    try {
      await signIn(email, password);
      // No navigation here: the effect above sends them on once the new
      // session — and with it the permissions the destination is derived
      // from — has actually landed. `submitting` stays true so the button
      // does not flicker back to "Sign in" during the redirect.
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not reach the server. Try again.",
      );
      setSubmitting(false);
      // The password is what gets retyped, so the cursor goes there.
      focusField("password");
    }
  }

  function focusField(name: "email" | "password") {
    form.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
  }

  return (
    <main className="sign-in-palette flex min-h-dvh flex-col bg-surface desktop:flex-row desktop:p-md">
      <BrandPanel />

      <div className="flex flex-1 flex-col items-center px-xl pt-huge pb-xl desktop:pb-md">
        <div className="w-full max-w-[420px] desktop:my-auto">
          {/* In colour here and reversed on the panel. Decorative: the panel
              has already announced the name. */}
          <Image
            src="/IconLogo.png"
            alt=""
            width={126}
            height={138}
            className="mb-xxl hidden h-[52px] w-auto desktop:block"
            priority
          />

          <h1 className="text-display text-ink">Welcome back</h1>
          <p className="mt-sm text-card-title font-normal text-ink-secondary">
            Sign in to continue to your laboratory.
          </p>

          <form
            ref={form}
            onSubmit={onSubmit}
            noValidate
            className="mt-xxxl flex flex-col gap-xxl [&_label]:mb-xs"
          >
            {error ? <Alert tone="error">{error}</Alert> : null}

            <TextField
              label="Email"
              type="email"
              name="email"
              autoComplete="username"
              // Both fields are required and there are only two, so it is
              // stated to assistive technology without an asterisk on each.
              aria-required
              autoFocus
              icon={<Mail />}
              placeholder="name@laboratory.com"
              className={CONTROL}
              error={attempted && !email.trim() ? "Enter your email address." : undefined}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />

            <PasswordField
              label="Password"
              name="password"
              autoComplete="current-password"
              aria-required
              icon={<Lock />}
              className={CONTROL}
              error={attempted && !password ? "Enter your password." : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="mt-sm min-h-[52px] w-full"
              loading={submitting}
              loadingLabel="Signing in…"
            >
              Sign in
            </Button>
          </form>
        </div>

        <p className="mt-auto pt-xxxl text-caption text-ink-secondary desktop:mt-0">
          &copy; {new Date().getFullYear()} {appConfig.name}
        </p>
      </div>
    </main>
  );
}

/** Taller than a dense form's control, with the focus ring on its own edge. */
const CONTROL = "min-h-[52px] focus-visible:-outline-offset-1 focus-visible:rounded-md";

/**
 * The brand half of the screen, on the rail's surface in this screen's palette: a band
 * with the logo on a phone, and the inset panel with the artwork on a desktop.
 */
function BrandPanel() {
  return (
    <div className="bg-sidebar-gradient flex flex-col px-xl py-xxl text-sidebar-ink desktop:w-[52%] desktop:max-w-[860px] desktop:overflow-hidden desktop:rounded-xl desktop:p-huge">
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
