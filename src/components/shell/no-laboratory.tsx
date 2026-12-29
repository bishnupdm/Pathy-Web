"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { SIGN_IN_FORM, SIGN_IN_SUBMIT, SignInFrame } from "@/features/sign-in/sign-in-frame";
import { ApprovalSteps } from "@/features/sign-in/steps";
import { useAuth } from "@/lib/auth-context";
import type { CurrentUser } from "@/lib/auth-context";

/**
 * Signed in, with no laboratory to work in: it is waiting for approval, it was
 * suspended, it has closed for good, or there is none.
 */
export function NoLaboratory({ user }: { user: CurrentUser }) {
  const { signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  // Missing from a session kept by an older version of this page.
  const closed = user.closedLaboratories ?? [];
  const waiting = closed.find((laboratory) => laboratory.status === "PENDING");
  const [title, words] = waiting
    ? [
        "Waiting for approval",
        `${waiting.name} is with us now. There is nothing more for you to do.`,
      ]
    : closed[0]
      ? [
          `${closed[0].name} is ${closed[0].status === "INACTIVE" ? "closed" : "suspended"}`,
          closed[0].status === "INACTIVE"
            ? "Nobody can sign in to it any more. Contact support if you still need its records."
            : "Nobody can work in it at the moment. Its records are kept. Contact support to open it again.",
        ]
      : [
          "No laboratory selected",
          "This session has no active laboratory. Ask an administrator to add you to one.",
        ];

  return (
    <SignInFrame title={title} description={words}>
      <div className={SIGN_IN_FORM}>
        {waiting ? <ApprovalSteps email={user.email} /> : null}
        {/* A reload renews the session, which is what notices an approval. */}
        <Button
          variant="primary"
          size="lg"
          className={SIGN_IN_SUBMIT}
          onClick={() => window.location.reload()}
        >
          Check again
        </Button>
        <Button
          variant="ghost"
          loading={leaving}
          onClick={() => {
            setLeaving(true);
            void signOut();
          }}
        >
          Sign out
        </Button>
      </div>
    </SignInFrame>
  );
}
