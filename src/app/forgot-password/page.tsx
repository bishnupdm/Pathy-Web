"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import {
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SIGN_IN_SUBMIT,
  SignInFields,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";
import { Address, Steps } from "@/features/sign-in/steps";

/**
 * Asking for a new password — docs/API.md §9.1.
 *
 * The answer never says whether the address has an account. Where the server
 * cannot send email it says who can help instead of offering a form that
 * would do nothing.
 */
export default function ForgotPasswordPage() {
  const [byEmail, setByEmail] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    apiData<{ passwordResetByEmail: boolean }>("/api/v1/auth/options")
      .then((options) => {
        if (current) setByEmail(options.passwordResetByEmail);
      })
      // The form then answers for itself.
      .catch(() => {
        if (current) setByEmail(true);
      });
    return () => {
      current = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (!email.trim()) return;

    setBusy(true);
    setError(null);
    try {
      await apiData("/api/v1/auth/forgot-password", { method: "POST", body: { email } });
      setSent(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.details[0] ?? caught.message)
          : "Could not reach the server. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link href="/login" className={SIGN_IN_LINK}>
      Back to sign in
    </Link>
  );

  if (sent) {
    return (
      <SignInFrame title="Check your email" description="One link lets you choose a new password.">
        <div className={SIGN_IN_FORM}>
          <Steps
            now={0}
            steps={[
              {
                title: "Open the link we sent you",
                note: (
                  <>
                    If <Address>{email.trim()}</Address> has an account, the link is on its way. It
                    works once, for 30 minutes. Not there yet? Look in the spam folder, or ask your
                    administrator to reset it for you.
                  </>
                ),
              },
              { title: "Choose a new password" },
            ]}
          />
          {back}
        </div>
      </SignInFrame>
    );
  }

  if (byEmail === false) {
    return (
      <SignInFrame
        title="Forgot your password?"
        description="Your laboratory's administrator can give you a new one."
      >
        <div className={SIGN_IN_FORM}>
          <Alert tone="info" title="Ask your administrator">
            They can reset it from Members: open your name and choose Reset password.
          </Alert>
          {back}
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame
      title="Forgot your password?"
      description="We will email you a link to choose a new one."
    >
      <form onSubmit={submit} noValidate className={SIGN_IN_FORM} aria-busy={byEmail === null}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <SignInFields>
          <TextField
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            aria-required
            autoFocus
            placeholder="name@laboratory.com"
            error={attempted && !email.trim() ? "Enter your email address." : undefined}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </SignInFields>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className={SIGN_IN_SUBMIT}
          disabled={byEmail === null}
          loading={busy}
          loadingLabel="Sending…"
        >
          Email me a link
        </Button>
        {back}
      </form>
    </SignInFrame>
  );
}
