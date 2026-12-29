"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { AcceptBox } from "@/features/public/accept-box";
import type { LegalDocument } from "@/features/public/legal";
import { newPasswordError, NewPasswordFields } from "@/features/sign-in/new-password";
import {
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SIGN_IN_SUBMIT,
  SignInFields,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";
import { ApprovalSteps } from "@/features/sign-in/steps";
import { useLinkToken } from "@/features/sign-in/use-link-token";

interface Signup {
  labName: string;
  ownerName: string;
  email: string;
  hasAccount: boolean;
  /** What to accept. Empty until the first are published. */
  agreements: LegalDocument[];
}

/** `token` with each answer, so a second link opened in this tab starts afresh. */
type Found = { token: string } & ({ signup: Signup } | { refused: string });

const wordsFor = (caught: unknown): string =>
  caught instanceof ApiError
    ? (caught.details[0] ?? caught.message)
    : "Could not reach the server. Try again.";

/** Behind the emailed link. Nothing exists until the button here is pressed. */
export default function FinishSignupPage() {
  const token = useLinkToken();
  const [found, setFound] = useState<Found | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ waitingForApproval: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let current = true;
    apiData<Signup>("/api/v1/auth/signup/check", { method: "POST", body: { token } })
      .then((signup) => {
        if (current) setFound({ token, signup });
      })
      .catch((caught: unknown) => {
        if (current) setFound({ token, refused: wordsFor(caught) });
      });
    return () => {
      current = false;
    };
  }, [token]);

  const answer = found?.token === token ? found : null;
  const signup = answer && "signup" in answer ? answer.signup : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!signup) return;
    setAttempted(true);
    const wrong = newPasswordError(password, again);
    if (!signup.hasAccount && (wrong.password || wrong.again)) return;
    if (signup.agreements.length > 0 && !accepted) return;

    setBusy(true);
    setError(null);
    try {
      setDone(
        await apiData("/api/v1/auth/signup/complete", {
          method: "POST",
          body: {
            token,
            ...(signup.hasAccount ? {} : { password }),
            accepted: signup.agreements.map(({ id }) => id),
          },
        }),
      );
    } catch (caught) {
      setError(wordsFor(caught));
    } finally {
      setBusy(false);
    }
  }

  const toSignIn = (
    <Link href="/login" className={SIGN_IN_LINK}>
      Go to sign in
    </Link>
  );

  if (done && signup) {
    return done.waitingForApproval ? (
      <SignInFrame
        title="Waiting for approval"
        description={`${signup.labName} is with us now. There is nothing more for you to do.`}
      >
        <div className={SIGN_IN_FORM}>
          <ApprovalSteps email={signup.email} />
          {toSignIn}
        </div>
      </SignInFrame>
    ) : (
      <SignInFrame
        title="Your laboratory is ready"
        description={`Sign in to ${signup.labName} as ${signup.email}.`}
      >
        <div className={SIGN_IN_FORM}>
          <LinkButton href="/login" variant="primary" size="lg" className={SIGN_IN_SUBMIT}>
            Sign in
          </LinkButton>
        </div>
      </SignInFrame>
    );
  }

  const refused = token === "" ? "Open it from the email again." : null;
  if (refused !== null || (answer && "refused" in answer)) {
    return (
      <SignInFrame
        title="This link does not work"
        description={refused ?? (answer && "refused" in answer ? answer.refused : "")}
      >
        <div className={SIGN_IN_FORM}>
          <LinkButton href="/signup" variant="primary" size="lg" className={SIGN_IN_SUBMIT}>
            Sign up again
          </LinkButton>
          {toSignIn}
        </div>
      </SignInFrame>
    );
  }

  if (!signup) {
    return (
      <SignInFrame title="One moment" description="Checking your link.">
        <div role="status" className="sr-only-label">
          Checking your link
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame
      title={signup.labName}
      description={
        signup.hasAccount
          ? `${signup.email} already has an account. Your password stays the same.`
          : `Choose a password for ${signup.email}.`
      }
    >
      <form onSubmit={submit} noValidate className={SIGN_IN_FORM}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        {signup.hasAccount ? null : (
          <SignInFields>
            <NewPasswordFields
              password={password}
              again={again}
              attempted={attempted}
              onPassword={setPassword}
              onAgain={setAgain}
            />
          </SignInFields>
        )}
        {signup.agreements.length > 0 ? (
          <AcceptBox
            documents={signup.agreements}
            checked={accepted}
            error={attempted && !accepted ? "Tick the box to accept." : undefined}
            onChange={setAccepted}
          />
        ) : null}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className={SIGN_IN_SUBMIT}
          loading={busy}
          loadingLabel="Setting up…"
        >
          Open my laboratory
        </Button>
      </form>
    </SignInFrame>
  );
}
