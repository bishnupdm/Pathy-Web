"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Mail, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { landingPath } from "@/components/shell/landing";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/field";
import {
  SIGN_IN_CONTROL,
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";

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
  /** The code comes second, and only for an account that uses one. */
  const [step, setStep] = useState<"password" | "code">("password");
  const [code, setCode] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blank fields are named only once a sign-in has been tried.
  const [attempted, setAttempted] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [signupOpen, setSignupOpen] = useState(false);

  // Offered only where it is open. Not knowing is not worth a message here.
  useEffect(() => {
    let current = true;
    apiData<{ open: boolean }>("/api/v1/auth/signup")
      .then((options) => {
        if (current) setSignupOpen(options.open);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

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
    if (step === "code" && !code.trim()) {
      focusField("code");
      return;
    }
    setSubmitting(true);

    try {
      await (step === "code" ? signIn(email, password, code) : signIn(email, password));
      // No navigation here: the effect above sends them on once the new
      // session — and with it the permissions the destination is derived
      // from — has actually landed. `submitting` stays true so the button
      // does not flicker back to "Sign in" during the redirect.
    } catch (caught) {
      setSubmitting(false);
      if (caught instanceof ApiError && caught.body.code === "CODE_REQUIRED") {
        setAttempted(false);
        setCode("");
        if (step === "password") setStep("code");
        else {
          setError(caught.message);
          focusField("code");
        }
        return;
      }
      setError(
        caught instanceof ApiError ? caught.message : "Could not reach the server. Try again.",
      );
      // The password is what gets retyped, so the cursor goes there.
      focusField(step === "code" ? "code" : "password");
    }
  }

  function startAgain() {
    setStep("password");
    setPassword("");
    setCode("");
    setRecovering(false);
    setError(null);
    setAttempted(false);
  }

  function focusField(name: "email" | "password" | "code") {
    form.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
  }

  if (step === "code") {
    return (
      <SignInFrame
        title="Enter your code"
        description="Open your authenticator app and type the 6-digit code it shows."
      >
        <form ref={form} onSubmit={onSubmit} noValidate className={SIGN_IN_FORM}>
          {error ? <Alert tone="error">{error}</Alert> : null}

          <TextField
            label="Code"
            name="code"
            autoComplete="one-time-code"
            inputMode={recovering ? "text" : "numeric"}
            aria-required
            autoFocus
            maxLength={40}
            icon={<ShieldCheck />}
            className={SIGN_IN_CONTROL}
            hint={recovering ? "One of the recovery codes you saved. Each works once." : undefined}
            error={attempted && !code.trim() ? "Enter the code." : undefined}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />

          <SubmitButton submitting={submitting} />

          <div className="flex flex-wrap justify-between gap-md">
            <button
              type="button"
              className={SIGN_IN_LINK}
              onClick={() => {
                setRecovering((on) => !on);
                setCode("");
                setAttempted(false);
                focusField("code");
              }}
            >
              {recovering ? "Use the app instead" : "Lost your phone?"}
            </button>
            <button type="button" className={SIGN_IN_LINK} onClick={startAgain}>
              Back to sign in
            </button>
          </div>
        </form>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame title="Welcome back" description="Sign in to continue to your laboratory.">
      <form ref={form} onSubmit={onSubmit} noValidate className={SIGN_IN_FORM}>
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
          className={SIGN_IN_CONTROL}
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
          className={SIGN_IN_CONTROL}
          error={attempted && !password ? "Enter your password." : undefined}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <SubmitButton submitting={submitting} />

        <Link href="/forgot-password" className={SIGN_IN_LINK}>
          Forgot your password?
        </Link>
        {signupOpen ? (
          <Link href="/signup" className={SIGN_IN_LINK}>
            New here? Open your laboratory
          </Link>
        ) : null}
      </form>
    </SignInFrame>
  );
}

function SubmitButton({ submitting }: { submitting: boolean }) {
  return (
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
  );
}
