"use client";

import { Bell, BellOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { emitGrowth } from "@/features/growth/store";
import { cn } from "@/lib/cn";
import { useProfile } from "../profile/ProfileProvider";
import { IosInstallGuide, PermissionHelp, PushPrefs } from "./PushHelp";
import {
  currentPushState,
  dismissPrompt,
  isIos,
  isStandalone,
  noteValue,
  PushError,
  type PushState,
  promptDismissed,
  subscribeWebPush,
  unsubscribeWebPush,
  valueSeen,
} from "./webpush";

/**
 * Web push opt-in. `card` shows only AFTER value was shown (3+ reads) and stays dismissed for 30 days;
 * `settings` is always available. Nothing is requested from the browser until the button is pressed.
 */
export function PushOptIn({
  variant = "card",
  countView = false,
  className,
}: {
  variant?: "card" | "settings";
  /** Count this render as one value-delivering read (story pages). */
  countView?: boolean;
  className?: string;
}) {
  const t = useTranslations("Parity.push");
  const profile = useProfile();
  const [state, setState] = useState<PushState | "loading">("loading");
  const [eligible, setEligible] = useState(variant === "settings");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [breaking, setBreaking] = useState(true);
  const [digest, setDigest] = useState(true);

  useEffect(() => {
    if (countView) noteValue();
    if (variant === "card") setEligible(valueSeen() && !promptDismissed());
    void currentPushState().then(setState);
  }, [variant, countView]);

  if (state === "loading" || !eligible) return null;
  const ios = isIos() && !isStandalone();
  if (
    variant === "card" &&
    (state === "denied" || state === "subscribed" || (state === "unsupported" && !ios))
  )
    return null;
  // iPhone Safari outside the Home Screen reports "unsupported": show the install steps instead of a dead end
  const needsInstall = ios && state !== "subscribed";

  async function enable() {
    setBusy(true);
    setMsg(null);
    try {
      await subscribeWebPush({ ensureDevice: profile.ensureDevice, kinds: { breaking, digest } });
      await profile.reload();
      setState("subscribed");
      emitGrowth("push");
      setMsg(t("done"));
    } catch (e) {
      const code = e instanceof PushError ? e.code : "failed";
      if (code === "denied") setState("denied");
      setMsg(
        code === "unsupported"
          ? t("unsupported")
          : code === "unavailable"
            ? t("unavailable")
            : code === "denied"
              ? t("denied")
              : t("error"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await unsubscribeWebPush();
      await profile.reload();
      setState("idle");
      setMsg(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={t("title")}
      data-testid="push-optin"
      className={cn("flex flex-col gap-3 rounded-lg ada-card p-4 shadow-e1", className)}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text">
          {state === "denied" || state === "unsupported" ? (
            <BellOff aria-hidden className="size-5" />
          ) : (
            <Bell aria-hidden className="size-5" />
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="ada-t-label">{state === "subscribed" ? t("enabled") : t("title")}</h3>
          {state !== "subscribed" ? <p className="ada-t-body-sm text-text-2">{t("text")}</p> : null}
        </div>
      </div>

      {state === "subscribed" && variant === "settings" ? <PushPrefs /> : null}

      {state === "idle" && !needsInstall ? (
        <div className="flex flex-wrap gap-x-4">
          <label className="ada-t-body-sm flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={breaking}
              onChange={(e) => setBreaking(e.target.checked)}
              className="size-4 accent-brand"
            />
            {t("breaking")}
          </label>
          <label className="ada-t-body-sm flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={digest}
              onChange={(e) => setDigest(e.target.checked)}
              className="size-4 accent-brand"
            />
            {t("digest")}
          </label>
        </div>
      ) : null}

      {needsInstall ? <IosInstallGuide /> : null}
      {state === "denied" ? <PermissionHelp /> : null}
      {state === "unsupported" && !needsInstall ? (
        <p className="ada-t-body-sm text-text-2">{t("unsupported")}</p>
      ) : null}
      {msg && state !== "denied" && state !== "unsupported" ? (
        <p role="status" className="ada-t-body-sm text-text-2">
          {msg}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {state === "idle" && !needsInstall ? (
          <>
            <Button onClick={() => void enable()} disabled={busy || (!breaking && !digest)}>
              {busy ? t("working") : t("enable")}
            </Button>
            {variant === "card" ? (
              <Button
                variant="ghost"
                onClick={() => {
                  dismissPrompt();
                  setEligible(false);
                }}
              >
                {t("later")}
              </Button>
            ) : null}
          </>
        ) : null}
        {state === "subscribed" ? (
          <Button variant="secondary" onClick={() => void disable()} disabled={busy}>
            {t("disable")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
