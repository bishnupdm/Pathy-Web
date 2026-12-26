"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatShortDate } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Surface, SurfaceHead } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { CHANNEL_LABEL } from "@/features/reports/delivery-types";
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
 * disclosure to authorise in advance, so it is not listed.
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

  // The desk needs no agreement: the patient is standing at it.
  const asked = consents?.filter((consent) => consent.channel !== "COUNTER") ?? [];

  return (
    <Surface as="section" aria-labelledby="consent-heading">
      <SurfaceHead as="h2" title="Send reports by" titleId="consent-heading" />
      <div className="px-xl py-md">
        {error ? (
          <Alert tone="error" className="mb-sm">
            {error}
          </Alert>
        ) : null}
        {consents === null ? (
          error ? null : (
            <p className="text-small text-ink-muted">Loading…</p>
          )
        ) : (
          <ul className="-my-sm grid gap-x-xxl tablet:max-[1279px]:grid-cols-2">
            {asked.map((consent) => {
              const labelId = `consent-${consent.channel}`;
              return (
                <li
                  key={consent.channel}
                  className="flex items-center justify-between gap-md py-sm border-border max-tablet:not-first:border-t min-[1280px]:not-first:border-t"
                >
                  <div className="min-w-0">
                    <p id={labelId} className="text-body text-ink">
                      {CHANNEL_LABEL[consent.channel]}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {consent.granted
                        ? "Patient agreed"
                        : consent.recorded
                          ? "Patient declined"
                          : "Not asked yet"}
                      {consent.updatedAt === null ? "" : ` · ${formatShortDate(consent.updatedAt)}`}
                      {/* Off already, so the switch cannot record a refusal. */}
                      {editable && !consent.recorded ? (
                        <>
                          {" · "}
                          <button
                            type="button"
                            disabled={busy !== null}
                            aria-label={`Patient declined ${CHANNEL_LABEL[consent.channel]}`}
                            onClick={() => void set(consent.channel, false)}
                            className="text-primary hover:underline"
                          >
                            Declined
                          </button>
                        </>
                      ) : null}
                    </p>
                  </div>
                  {editable ? (
                    <Switch
                      labelledBy={labelId}
                      checked={consent.granted}
                      disabled={busy !== null}
                      onChange={(granted) => void set(consent.channel, granted)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Surface>
  );
}
