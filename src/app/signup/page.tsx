"use client";

import { useEffect, useState } from "react";
import type { InputHTMLAttributes } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { LinkButton } from "@/components/ui/link-button";
import {
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SIGN_IN_SUBMIT,
  SignInFields,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";

interface FormField extends Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "autoComplete" | "maxLength" | "placeholder"
> {
  name: string;
  label: string;
  missing: string;
  /** Shares its line with the next one, where there is room for two. */
  half?: boolean;
}

const FIELDS = [
  {
    name: "labName",
    label: "Laboratory name",
    placeholder: "Sunrise Diagnostics",
    autoComplete: "organization",
    maxLength: 180,
    missing: "Enter your laboratory's name.",
  },
  {
    name: "ownerName",
    label: "Your name",
    placeholder: "Asha Verma",
    half: true,
    autoComplete: "name",
    maxLength: 200,
    missing: "Enter your name.",
  },
  {
    name: "phone",
    label: "Telephone",
    placeholder: "98765 43210",
    type: "tel",
    half: true,
    autoComplete: "tel",
    maxLength: 30,
    missing: "Enter your telephone number.",
  },
  {
    name: "email",
    label: "Email",
    type: "email",
    placeholder: "name@laboratory.com",
    autoComplete: "email",
    maxLength: 255,
    missing: "Enter your email address.",
  },
] as const satisfies readonly FormField[];

type Values = Record<(typeof FIELDS)[number]["name"], string>;

/**
 * Opening a laboratory — docs/SAAS_PLAN.md §4.6.
 *
 * Asks for no password: it is chosen after the emailed link, by whoever can
 * open it. The answer never says whether the address already has an account.
 */
export default function SignupPage() {
  const [open, setOpen] = useState<boolean | null>(null);
  const [values, setValues] = useState<Values>({
    labName: "",
    ownerName: "",
    phone: "",
    email: "",
  });
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    apiData<{ open: boolean }>("/api/v1/auth/signup")
      .then((options) => {
        if (current) setOpen(options.open);
      })
      // The form then answers for itself.
      .catch(() => {
        if (current) setOpen(true);
      });
    return () => {
      current = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (FIELDS.some((field) => !values[field.name].trim())) return;

    setBusy(true);
    setError(null);
    try {
      await apiData("/api/v1/auth/signup", { method: "POST", body: values });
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
      <SignInFrame title="Check your email" description="The link works once, for 24 hours.">
        <div className={SIGN_IN_FORM}>
          <Alert tone="success">
            We have sent {values.email.trim()} a link to finish setting up {values.labName.trim()}.
          </Alert>
          <p className="text-small text-ink-secondary">
            Nothing after a few minutes? Look in the spam folder.
          </p>
          <button type="button" className={SIGN_IN_LINK} onClick={() => setSent(false)}>
            Use a different email
          </button>
          {back}
        </div>
      </SignInFrame>
    );
  }

  if (open === false) {
    return (
      <SignInFrame
        otherWay={{ question: "Already have an account?", label: "Sign in", href: "/login" }}
        title="Sign-up is not open"
        description="New laboratories cannot join just now."
      >
        <div className={SIGN_IN_FORM}>
          <LinkButton href="/pricing" size="lg" className={SIGN_IN_SUBMIT}>
            See plans and prices
          </LinkButton>
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame
      otherWay={{ question: "Already have an account?", label: "Sign in", href: "/login" }}
      title="Create your account"
      description="We will email you a link to finish setting up."
    >
      <form onSubmit={submit} noValidate className={SIGN_IN_FORM} aria-busy={open === null}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <SignInFields>
          {FIELDS.map((field: FormField & { name: keyof Values }, index) => {
            const { missing, name, half, ...input } = field;
            return (
              <TextField
                key={name}
                className={half ? "half" : ""}
                {...input}
                name={name}
                aria-required
                autoFocus={index === 0}
                error={attempted && !values[name].trim() ? missing : undefined}
                value={values[name]}
                onChange={(event) => setValues((now) => ({ ...now, [name]: event.target.value }))}
              />
            );
          })}
        </SignInFields>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className={SIGN_IN_SUBMIT}
          disabled={open === null}
          loading={busy}
          loadingLabel="Sending…"
        >
          Email me a link
        </Button>
      </form>
    </SignInFrame>
  );
}
