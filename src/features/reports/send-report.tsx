"use client";

import { useState } from "react";
import { Globe, Mail, Send, Smartphone, Store, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { Menu, MenuChevron, MenuItem, MenuLink } from "@/components/ui/menu";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import type { ChannelOffer, Delivery, DeliveryChannel, WhatsAppMessage } from "./delivery-types";
import type { Report } from "./types";

/** Where the message is opened. */
type WhatsAppPlace = "web" | "app";

const DONE: Record<DeliveryChannel, string> = {
  COUNTER: "Recorded as handed over at the counter",
  EMAIL: "Queued to send by email",
  WHATSAPP: "Queued to send by WhatsApp",
};

/**
 * The two ways a released report leaves from the page's header —
 * docs/UI_IMPLEMENTATION_PLAN.md §BG.
 *
 * - **Send report**: the counter, and email where this patient can have it.
 * - **WhatsApp**: opens a message to the patient, ready to send, in WhatsApp Web
 *   or in the app. It carries a link that expires and never the document.
 *
 * Only for a released report. Nobody can send anything else.
 */
export function SendReport({
  report,
  sent,
  onError,
}: {
  report: Report;
  /** This version has already gone out, so sending it is no longer what is next. */
  sent: boolean;
  /** A refusal needs acting on, so the page keeps it in view (docs/DESIGN.md §46). */
  onError: (message: string | null) => void;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const allowed = report.status === "RELEASED" && can("report:deliver");
  const { data: offers, error } = useApi<ChannelOffer[]>(
    allowed ? `/api/v1/reports/${report.id}/delivery-channels` : null,
  );
  if (!allowed) return null;

  const offer = (channel: DeliveryChannel) => offers?.find((one) => one.channel === channel);
  const email = offer("EMAIL");
  const whatsapp = offer("WHATSAPP");
  const waiting = offers === undefined && error === null;

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    onError(null);
    try {
      await work();
    } catch (caught) {
      onError(
        caught instanceof ApiError
          ? caught.message
          : "Could not do that. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const send = (channel: DeliveryChannel) =>
    attempt(async () => {
      // The channel is the whole payload: where it goes is the patient's record,
      // which the server reads (`CreateDeliveryDto`).
      await apiData<Delivery>(`/api/v1/reports/${report.id}/deliveries`, {
        method: "POST",
        body: { channel },
      });
      toast.success(DONE[channel], report.reportNumber);
    });

  function openWhatsApp(place: WhatsAppPlace) {
    // Opened by the click itself. A browser blocks a tab opened later, once the
    // server has answered.
    const tab = place === "web" ? window.open("", "_blank") : null;
    if (place === "web" && tab === null) {
      onError("The browser blocked the new tab. Allow pop-ups for this site and try again.");
      return;
    }
    if (tab) tab.opener = null;

    void attempt(async () => {
      try {
        const { phone, text } = await apiData<WhatsAppMessage>(
          `/api/v1/reports/${report.id}/whatsapp-message`,
          { method: "POST", body: {} },
        );
        const query = `phone=${phone}&text=${encodeURIComponent(text)}`;
        if (tab) tab.location.href = `https://web.whatsapp.com/send?${query}`;
        else window.open(`whatsapp://send?${query}`, "_self");
      } catch (caught) {
        tab?.close();
        throw caught;
      }
      // Not "sent": that is one more press, and it is made in WhatsApp.
      toast.success("Message ready in WhatsApp", "Press Send there to finish.");
    });
  }

  return (
    <>
      <Menu
        label="Send report"
        button={sent ? "secondary" : "primary"}
        disabled={busy || waiting}
        trigger={
          <>
            <Send aria-hidden="true" className="size-4" />
            Send report
            <MenuChevron className="" />
          </>
        }
      >
        {/* The counter needs nothing, so it stands even if the rest is unknown. */}
        <Choice icon={Store} title="Hand over at counter" onSelect={() => void send("COUNTER")} />
        {email?.available ? (
          <Choice
            icon={Mail}
            title="Email"
            detail={email.destination}
            onSelect={() => void send("EMAIL")}
          />
        ) : null}
      </Menu>

      <Menu
        label="WhatsApp"
        button="whatsapp"
        disabled={busy || waiting}
        trigger={
          <>
            <WhatsAppIcon />
            WhatsApp
            <MenuChevron className="" />
          </>
        }
      >
        {whatsapp?.byHand?.available ? (
          <>
            <Choice
              icon={Globe}
              title="WhatsApp Web"
              detail="Opens in a new tab"
              onSelect={() => openWhatsApp("web")}
            />
            <Choice
              icon={Smartphone}
              title="WhatsApp app"
              detail="Opens the app on this device"
              onSelect={() => openWhatsApp("app")}
            />
          </>
        ) : (
          <p className="max-w-70 px-md py-sm text-small text-ink-secondary">
            {whatsapp?.byHand?.reason ?? "Could not check whether this can go by WhatsApp."}
          </p>
        )}
        {/* Only where the laboratory has its own account with WhatsApp. */}
        {whatsapp?.available ? (
          <Choice
            icon={Zap}
            title="Send automatically"
            detail={whatsapp.destination}
            onSelect={() => void send("WHATSAPP")}
          />
        ) : null}
        {whatsapp?.byHand?.onPatient && can("patient:read") ? (
          <MenuLink href={`/patients/${report.patientId}`}>
            <span className="text-primary">Open patient details</span>
          </MenuLink>
        ) : null}
      </Menu>
    </>
  );
}

function Choice({
  icon: Icon,
  title,
  detail,
  onSelect,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string | null;
  onSelect: () => void;
}) {
  return (
    <MenuItem onSelect={onSelect}>
      <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{title}</span>
        {detail ? <span className="text-caption text-ink-muted">{detail}</span> : null}
      </span>
    </MenuItem>
  );
}
