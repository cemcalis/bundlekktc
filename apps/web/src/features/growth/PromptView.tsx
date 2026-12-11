"use client";

import type { GrowthSurface, PromptDecision } from "@ada/shared";
import { AppWindow, Check, Download, Share, SquarePlus, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { appDownloadUrl, promptInstall, type WebEnv } from "./env";
import { HowTo } from "./HowTo";
import { acceptPrompt, dismissPrompt } from "./store";
import "./growth.css";

/** Trigger -> which account copy fits the moment the user just had. */
const ACCOUNT_KEYS = ["save", "follow", "syncSaved", "districtAlerts", "push"] as const;
type AccountKey = (typeof ACCOUNT_KEYS)[number];
const accountKey = (t: string): AccountKey | null =>
  (ACCOUNT_KEYS as readonly string[]).includes(t) ? (t as AccountKey) : null;

const ICON = {
  install: Download,
  app: AppWindow,
  account: UserRound,
  widget: SquarePlus,
  storyWidget: SquarePlus,
} as const;

export function useCopy(d: PromptDecision) {
  const t = useTranslations("Growth");
  const k = d.id === "account" ? accountKey(d.trigger) : null;
  const base = d.id === "account" && k ? `account.${k}` : d.id;
  const id = d.id === "storyWidget" ? "storyWidget" : base;
  return {
    title: t(`${id}.title` as never),
    // variant B is the shorter arm (title + action only); both arms are measured through prompt_* events
    body: d.variant === "B" ? null : t(`${id}.body` as never),
  };
}

/** The guide an iOS Safari reader needs (no native install prompt exists there). */
export function InstallGuide({ ios }: { ios: boolean }) {
  const g = useTranslations("Growth");
  const t = useTranslations("Growth.install");
  const steps = ios
    ? [
        { icon: Share, text: t("iosStep1") },
        { icon: SquarePlus, text: t("iosStep2") },
        { icon: Check, text: t("iosStep3") },
      ]
    : [{ icon: Download, text: t("chromeStep") }];
  return (
    <HowTo
      steps={steps}
      stepLabel={(n) => g("widgetsPage.stepLabel", { n })}
      animLabel={g("widgetsPage.animLabel")}
    />
  );
}

/** Primary action of a decision. Returns once the user has chosen (the caller closes the prompt). */
export function usePrimary(d: PromptDecision, surface: GrowthSurface, env: WebEnv, openGuide: () => void) {
  const url = appDownloadUrl();
  return async () => {
    acceptPrompt(d, surface);
    if (d.id === "install") {
      if (d.method === "prompt" && env.canInstall) await promptInstall();
      else openGuide();
    }
    if (d.id === "app" && url) window.open(url, "_blank", "noopener");
  };
}

export function PromptCard({
  decision,
  surface,
  env,
  onClose,
  onGuide,
  tone = "card",
  className,
}: {
  decision: PromptDecision;
  surface: GrowthSurface;
  env: WebEnv;
  onClose: () => void;
  onGuide: () => void;
  tone?: "card" | "banner" | "note";
  className?: string;
}) {
  const t = useTranslations("Growth");
  const copy = useCopy(decision);
  const Icon = ICON[decision.id];
  const primary = usePrimary(decision, surface, env, onGuide);
  const label: Record<string, string> = {
    install: decision.method === "prompt" ? t("install.cta") : t("install.guide"),
    app: t("app.cta"),
    account: t("account.cta"),
    widget: t("widget.cta"),
    storyWidget: t("storyWidget.cta"),
  };
  const close = (never: boolean) => {
    dismissPrompt(decision, surface, never);
    onClose();
  };
  const action: ReactNode =
    decision.id === "account" ? (
      <ButtonLink
        href="/ayarlar/hesap"
        size="sm"
        onClick={() => {
          acceptPrompt(decision, surface);
        }}
      >
        {label.account}
      </ButtonLink>
    ) : (
      <Button
        size="sm"
        onClick={async () => {
          await primary();
          onClose();
        }}
      >
        {label[decision.id]}
      </Button>
    );
  return (
    <aside
      aria-label={copy.title}
      data-growth={decision.id}
      className={cn(
        "ada-growth-card ada-card flex flex-col gap-3 rounded-lg",
        tone === "banner" ? "p-3 sm:flex-row sm:items-center" : "p-4",
        tone === "note" && "p-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text">
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="ada-t-label">{copy.title}</p>
          {copy.body ? <p className="ada-t-body-sm mt-0.5 text-text-2">{copy.body}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:justify-end">
        {action}
        <Button size="sm" variant="ghost" onClick={() => close(false)}>
          {t("common.later")}
        </Button>
        <button
          type="button"
          onClick={() => close(true)}
          className="ada-t-caption inline-flex min-h-11 items-center px-2 text-text-3 underline-offset-4 hover:underline"
        >
          {t("common.never")}
        </button>
      </div>
    </aside>
  );
}
