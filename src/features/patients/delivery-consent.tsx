"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CHANNEL_DESCRIPTION, CHANNEL_LABEL } from "@/features/reports/delivery-types";
import type { DeliveryChannel, DeliveryConsent } from "@/features/reports/delivery-types";

/**
 * Whether this patient has agreed to be sent their reports a given way —
 * docs/PHASES.md Phase 12.3, docs/DESIGN.md §36.
 *
 * ## It lives on the patient screen because that is where it can be asked
 *
 * Consent is a property of the person, given once and standing until they
 * change it. Putting it on the report screen would mean asking again for
 * every document, and would leave the question unanswerable at the one moment
 * somebody is registering the patient and could simply ask them.
 *
 * ## "Never asked" is shown as itself
 *
 * Both a refusal and an unanswered question stop a report being sent, and
 * they call for different conversations at the desk — so the unanswered ones
 * say "not asked" rather than borrowing the word "no".
 *
 * ## The counter needs no consent
 *
 * Handing somebody their own report while they stand at the desk is not a
 * disclosure to authorise in advance, so it is listed for completeness and
 * not offered as a choice.
 */
export function DeliveryConsentSection({ patientId }: { patientId: string }) {
  const { can } = useAuth();

  const [consents, setConsents] = useState<readonly DeliveryConsent[] | null>(null);
  const [busy, setBusy] = useState<DeliveryChannel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const editable = can("patient:update");

  useEffect(() => {
    const controller = new AbortController();

    apiData<DeliveryConsent[]>(`/api/v1/patients/${patientId}/delivery-consent`, {
      signal: controller.signal,
    })
      .then((loaded) => {
        if (!controller.signal.aborted) setConsents(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load this patient's delivery preferences.");
      });

    return () => controller.abort();
  }, [patientId]);

  async function set(channel: DeliveryChannel, granted: boolean) {
    setBusy(channel);
    setError(null);

    try {
      setConsents(
        await apiData<DeliveryConsent[]>(`/api/v1/patients/${patientId}/delivery-consent`, {
          method: "PUT",
          body: { channel, granted },
        }),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not record that. Check the connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  if (!can("patient:read")) return null;

  return (
    <section aria-labelledby="consent-heading" className="flex flex-col gap-md">
      <h2 id="consent-heading" className="text-section-title text-ink">
        Report delivery consent
      </h2>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {consents === null ? (
        <p className="text-body text-ink-secondary">Loading…</p>
      ) : (
        <ul className="grid gap-md tablet:grid-cols-3">
          {consents.map((consent) => (
            <li
              key={consent.channel}
              className="flex flex-col gap-sm rounded-sm border border-border bg-surface p-lg"
            >
              <span className="text-body font-semibold text-ink">
                {CHANNEL_LABEL[consent.channel]}
              </span>
              <span className="text-caption text-ink-muted">
                {CHANNEL_DESCRIPTION[consent.channel]}
              </span>

              {consent.channel === "COUNTER" ? (
                <span className="text-small text-ink-secondary">
                  No consent needed — the patient is at the desk.
                </span>
              ) : (
                <>
                  <span className="text-small text-ink">
                    {consent.granted ? "Agreed" : consent.recorded ? "Declined" : "Not asked yet"}
                    {consent.updatedAt === null ? "" : ` · ${formatDateTime(consent.updatedAt)}`}
                  </span>

                  {editable ? (
                    <div className="flex flex-wrap gap-sm">
                      <Button
                        type="button"
                        variant={consent.granted ? "secondary" : "primary"}
                        disabled={busy !== null}
                        onClick={() => void set(consent.channel, true)}
                      >
                        {consent.granted ? "Still agreed" : "They agree"}
                      </Button>
                      <Button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void set(consent.channel, false)}
                      >
                        They decline
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
