"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { newPasswordError, NewPasswordFields } from "@/features/sign-in/new-password";
import {
  SIGN_IN_CONTROL,
  SIGN_IN_FORM,
  SIGN_IN_LINK,
  SignInFrame,
} from "@/features/sign-in/sign-in-frame";

function watchHash(notify: () => void): () => void {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

/** Where the emailed link lands. Its token is after the `#`, so it is never sent in a URL. */
export default function ResetPasswordPage() {
  const token = useSyncExternalStore(
    watchHash,
    () => window.location.hash.slice(1),
    () => null,
  );
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const wrong = newPasswordError(password, again);
    if (wrong.password || wrong.again) return;

    setBusy(true);
    setError(null);
    try {
      await apiData("/api/v1/auth/reset-password", {
        method: "POST",
        body: { token, newPassword: password },
      });
      setDone(true);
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

  if (done) {
    return (
      <SignInFrame title="Password changed" description="You have been signed out everywhere.">
        <div className={SIGN_IN_FORM}>
          <Alert tone="success">Sign in with your new password.</Alert>
          <Link href="/login" className={SIGN_IN_LINK}>
            Go to sign in
          </Link>
        </div>
      </SignInFrame>
    );
  }

  if (token === "") {
    return (
      <SignInFrame title="This link is not complete" description="Open it from the email again.">
        <div className={SIGN_IN_FORM}>
          <Link href="/forgot-password" className={SIGN_IN_LINK}>
            Ask for a new link
          </Link>
        </div>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame title="Choose a new password" description="Then sign in with it.">
      <form onSubmit={submit} noValidate className={SIGN_IN_FORM}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <NewPasswordFields
          password={password}
          again={again}
          attempted={attempted}
          className={SIGN_IN_CONTROL}
          onPassword={setPassword}
          onAgain={setAgain}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="mt-sm min-h-[52px] w-full"
          disabled={token === null}
          loading={busy}
          loadingLabel="Saving…"
        >
          Save password
        </Button>
        <Link href="/forgot-password" className={SIGN_IN_LINK}>
          Ask for a new link
        </Link>
      </form>
    </SignInFrame>
  );
}
