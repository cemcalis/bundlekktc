// biome-ignore-all lint/a11y/useSemanticElements: role=switch button is the intended big toggle
"use client";

import { useLocale } from "next-intl";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PushOptIn } from "@/features/push/PushOptIn";
import { getEasyCopy } from "@/features/settings/easy-copy";
import { setEasy, useEasy } from "@/features/settings/easy-store";
import { Link } from "@/i18n/navigation";
import { WELCOME_KEY } from "./welcome";

/**
 * First-run card, the shortest honest flow: Kolay mod in one plain sentence, three to five interests (one tap to
 * the interests page), notifications with a plain explanation. No account. Skippable. Never modal, never blocks reading.
 */
export default function WelcomeCard({ onClose }: { onClose: () => void }) {
  const locale = useLocale();
  const c = getEasyCopy(locale);
  const easy = useEasy();
  const [step, setStep] = useState<"one" | "two">("one");
  const close = () => {
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch {
      /* storage blocked: it may show again next visit */
    }
    onClose();
  };
  return (
    <section
      data-growth-off=""
      aria-labelledby="welcome-title"
      className="ada-above-tabbar fixed inset-x-3 bottom-3 z-[var(--ada-z-header,40)] mx-auto flex max-w-md flex-col gap-3 rounded-xl border-2 border-border-strong bg-surface p-4 shadow-e3 md:bottom-6"
      style={{ marginBlockEnd: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="welcome-title" className="ada-t-h3">
            {c.welcomeTitle}
          </h2>
          <p className="ada-t-body-sm text-text-2">{c.welcomeBody}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={close}>
          {c.welcomeSkip}
        </Button>
      </div>
      {step === "one" ? (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={easy.enabled}
            onClick={() => setEasy({ enabled: !easy.enabled })}
            className={`ada-easy-keep flex items-center justify-between gap-3 rounded-lg border-2 px-4 py-3 text-start ${easy.enabled ? "border-brand bg-brand-soft text-brand-soft-text" : "border-border-strong bg-bg-sunken text-text-1"}`}
          >
            <span>
              <span className="ada-t-label block">{c.title}</span>
              <span className="ada-t-body-sm block">{c.welcomeEasy}</span>
            </span>
            <span className="ada-t-label shrink-0 rounded-pill bg-surface px-3 py-1">
              {easy.enabled ? c.on : c.off}
            </span>
          </button>
          <div className="flex flex-wrap gap-2">
            <Link href="/ilgi-alanlari" onClick={close} className={buttonClasses({ variant: "secondary" })}>
              {c.welcomeInterestsCta}
            </Link>
            <Button onClick={() => setStep("two")}>{c.welcomeNotifs}</Button>
          </div>
        </>
      ) : (
        <>
          <p className="ada-t-body-sm text-text-2">{c.welcomeNotifsBody}</p>
          <PushOptIn variant="settings" />
          <Button onClick={close}>{c.welcomeDone}</Button>
        </>
      )}
    </section>
  );
}
