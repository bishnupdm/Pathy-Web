"use client";

import { useEffect, useState } from "react";
import { Building2, Mail, Phone, User } from "lucide-react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import {
  SIGN_IN_CONTROL,
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";

const FIELDS = [
  {
    name: "labName",
    label: "Laboratory name",
    icon: <Building2 />,
    autoComplete: "organization",
    maxLength: 180,
    missing: "Enter your laboratory's name.",
  },
  {
    name: "ownerName",
    label: "Your name",
    icon: <User />,
    autoComplete: "name",
    maxLength: 200,
    missing: "Enter your name.",
  },
  {
    name: "phone",
    label: "Telephone",
    type: "tel",
    icon: <Phone />,
    autoComplete: "tel",
    maxLength: 30,
    missing: "Enter your telephone number.",
  },
  {
    name: "email",
    label: "Email",
    type: "email",
    icon: <Mail />,
    autoComplete: "email",
    maxLength: 255,
    missing: "Enter your email address.",
  },
] as const;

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

  const prices = (
    <Link href="/pricing" className={SIGN_IN_LINK}>
      See plans and prices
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
      <SignInFrame title="Sign-up is not open" description="New laboratories cannot join just now.">
        <div className={SIGN_IN_FORM}>
          {prices}
          {back}
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame
      title="Open your laboratory"
      description="We will email you a link to finish setting it up."
    >
      <form onSubmit={submit} noValidate className={SIGN_IN_FORM} aria-busy={open === null}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        {FIELDS.map(({ missing, name, ...field }, index) => (
          <TextField
            key={name}
            {...field}
            name={name}
            aria-required
            autoFocus={index === 0}
            className={SIGN_IN_CONTROL}
            error={attempted && !values[name].trim() ? missing : undefined}
            value={values[name]}
            onChange={(event) => setValues((now) => ({ ...now, [name]: event.target.value }))}
          />
        ))}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="mt-sm min-h-[52px] w-full"
          disabled={open === null}
          loading={busy}
          loadingLabel="Sending…"
        >
          Email me a link
        </Button>
        {prices}
        {back}
      </form>
    </SignInFrame>
  );
}
