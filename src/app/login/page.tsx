"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { appConfig } from "@/config/app";

/**
 * Sign in.
 *
 * Deliberately plain: one card, two fields, no marketing treatment
 * (docs/DESIGN.md §4, §84). This is the first screen of a shift, used many
 * times a day by the same people.
 *
 * The error is whatever the server said — always "Invalid email or
 * password", never anything that distinguishes an unknown address from a
 * wrong password (docs/API.md §9).
 */
export default function LoginPage() {
  const { signIn, user, loading } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Already signed in — recovered from the refresh cookie.
  useEffect(() => {
    if (!loading && user) router.replace("/patients");
  }, [loading, user, router]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await signIn(email, password);
      router.replace("/patients");
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not reach the server. Try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-lg py-xxxl">
      <div className="w-full max-w-[400px]">
        <h1 className="text-page-title text-ink">{appConfig.name}</h1>
        <p className="mt-xs text-small text-ink-secondary">Sign in to continue.</p>

        <form
          onSubmit={onSubmit}
          noValidate
          className="mt-xxl flex flex-col gap-lg rounded-lg border border-border bg-surface p-xxl shadow-card"
        >
          {error ? (
            <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
              {error}
            </p>
          ) : null}

          <TextField
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <TextField
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </main>
  );
}
