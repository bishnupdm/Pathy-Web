"use client";

import { Lock } from "lucide-react";

import { PasswordField } from "@/components/ui/field";

export const SHORTEST_PASSWORD = 8;

/** What is wrong with a new password, or undefined when it may be sent. */
export function newPasswordError(password: string, again: string) {
  return {
    password:
      password.length < SHORTEST_PASSWORD
        ? `Use at least ${String(SHORTEST_PASSWORD)} characters.`
        : undefined,
    again: password !== again ? "The two passwords are not the same." : undefined,
  };
}

/** A new password, typed twice. The second box is checked here and never sent. */
export function NewPasswordFields({
  password,
  again,
  attempted,
  className,
  onPassword,
  onAgain,
}: {
  password: string;
  again: string;
  /** Mistakes are named only once somebody has tried to save. */
  attempted: boolean;
  className?: string;
  onPassword: (value: string) => void;
  onAgain: (value: string) => void;
}) {
  const errors = newPasswordError(password, again);
  const shared = {
    autoComplete: "new-password",
    maxLength: 256,
    icon: <Lock />,
    className,
    "aria-required": true,
  };

  return (
    <>
      <PasswordField
        {...shared}
        label="New password"
        name="new-password"
        hint={`At least ${String(SHORTEST_PASSWORD)} characters.`}
        error={attempted ? errors.password : undefined}
        value={password}
        onChange={(event) => onPassword(event.target.value)}
      />
      <PasswordField
        {...shared}
        label="Type it again"
        name="new-password-again"
        error={attempted && !errors.password ? errors.again : undefined}
        value={again}
        onChange={(event) => onAgain(event.target.value)}
      />
    </>
  );
}
