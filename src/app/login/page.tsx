"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { landingPath } from "@/components/shell/landing";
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

  // Already signed in — either recovered from the refresh cookie, or just
  // now, by the submission below. `??` because a session with no screen at
  // all is sent to the dashboard, which is the one place that says so.
  useEffect(() => {
    if (!loading && user) router.replace(landingPath(can) ?? "/dashboard");
  }, [loading, user, can, router]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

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
