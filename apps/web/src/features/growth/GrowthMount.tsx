"use client";

import {
  decidePrompt,
  type PromptDecision,
  type PromptTrigger,
  recordFollow,
  recordRead,
  recordSave,
  recordVisit,
} from "@ada/shared";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Overlay";
import { useEasy } from "@/features/settings/easy-store";
import { usePathname } from "@/i18n/navigation";
import { useWebEnv } from "./env";
import { GuideSheet } from "./GuideSheet";
import { PromptCard, useCopy, usePrimary } from "./PromptView";
import { useSignedIn } from "./session";
import {
  acceptPrompt,
  dismissPrompt,
  growthSeed,
  isSessionShown,
  loadGrowth,
  onGrowth,
  shownPrompt,
  updateGrowth,
} from "./store";
import { surfaceOf } from "./surface";

/**
 * Mounted once in AppShell. Counts visits and story reads (local only), and answers "value moments" (save, follow, push
 * opt-in) with ONE gentle invitation: a bottom sheet, or a calm bottom note in Kolay mod. Passive cards and the footer
 * banner live in GrowthSlot. Nothing shows on 404, legal, settings, admin or full-screen readers.
 */
export function GrowthMount() {
  const pathname = usePathname();
  const surface = surfaceOf(pathname);
  const env = useWebEnv();
  const easy = useEasy().enabled;
  const signedIn = useSignedIn();
  const [decision, setDecision] = useState<PromptDecision | null>(null);
  const [guide, setGuide] = useState(false);
  const live = useRef({ surface, env, easy, signedIn });
  live.current = { surface, env, easy, signedIn };

  useEffect(() => {
    updateGrowth((s) => recordVisit(s, Date.now()));
  }, []);
  const lastRead = useRef("");
  useEffect(() => {
    if (surface !== "story" || lastRead.current === pathname) return;
    lastRead.current = pathname;
    updateGrowth(recordRead);
  }, [pathname, surface]);

  useEffect(
    () =>
      onGrowth((trigger: PromptTrigger) => {
        updateGrowth((s) =>
          trigger === "save" ? recordSave(s) : trigger === "follow" ? recordFollow(s) : s,
        );
        // let the "saved" toast be seen first
        setTimeout(() => {
          const { surface, env, easy, signedIn } = live.current;
          if (isSessionShown() || document.querySelector("[data-growth-off]")) return;
          const st = loadGrowth();
          const ctx = {
            platform: "web" as const,
            surface,
            easy,
            standalone: env.standalone,
            canInstall: env.canInstall,
            iosSafari: env.iosSafari,
            mobileBrowser: env.mobileBrowser && !!process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL,
            signedIn,
            pastFirstScreen: scrollY > innerHeight * 0.9,
            seed: growthSeed(),
          };
          const d =
            decidePrompt(st, { ...ctx, trigger }, Date.now()) ??
            (trigger === "save" ? decidePrompt(st, { ...ctx, trigger: "syncSaved" }, Date.now()) : null);
          if (!d) return;
          shownPrompt(d, surface);
          setDecision(d);
        }, 1400);
      }),
    [],
  );

  // a decision belongs to the page it appeared on
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on navigation only
  useEffect(() => setDecision(null), [pathname]);

  return (
    <>
      {decision?.placement === "sheet" ? (
        <PromptSheet
          decision={decision}
          surface={surface}
          env={env}
          onClose={() => setDecision(null)}
          onGuide={() => setGuide(true)}
        />
      ) : decision ? (
        <div
          className="fixed inset-x-0 z-[var(--ada-z-sheet)] px-3"
          style={{ bottom: "calc(var(--ada-tabbar-h, 0px) + 0.75rem)" }}
        >
          <PromptCard
            decision={decision}
            surface={surface}
            env={env}
            tone="note"
            className="mx-auto max-w-xl shadow-e2"
            onClose={() => setDecision(null)}
            onGuide={() => setGuide(true)}
          />
        </div>
      ) : null}
      <GuideSheet open={guide} onOpenChange={setGuide} ios={env.iosSafari} />
    </>
  );
}

function PromptSheet({
  decision,
  surface,
  env,
  onClose,
  onGuide,
}: {
  decision: PromptDecision;
  surface: ReturnType<typeof surfaceOf>;
  env: ReturnType<typeof useWebEnv>;
  onClose: () => void;
  onGuide: () => void;
}) {
  const t = useTranslations("Growth");
  const copy = useCopy(decision);
  const primary = usePrimary(decision, surface, env, onGuide);
  const label =
    decision.id === "account"
      ? t("account.cta")
      : decision.id === "app"
        ? t("app.cta")
        : decision.method === "prompt"
          ? t("install.cta")
          : t("install.guide");
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) {
          dismissPrompt(decision, surface, false);
          onClose();
        }
      }}
    >
      <DialogContent
        side="bottom"
        title={copy.title}
        footer={
          <div className="flex flex-col gap-2">
            {decision.id === "account" ? (
              <ButtonLink
                href="/ayarlar/hesap"
                block
                onClick={() => {
                  acceptPrompt(decision, surface);
                  onClose();
                }}
              >
                {label}
              </ButtonLink>
            ) : (
              <Button
                block
                onClick={async () => {
                  await primary();
                  onClose();
                }}
              >
                {label}
              </Button>
            )}
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  dismissPrompt(decision, surface, false);
                  onClose();
                }}
              >
                {t("common.later")}
              </Button>
              <button
                type="button"
                className="ada-t-caption inline-flex min-h-11 items-center px-2 text-text-3 underline-offset-4 hover:underline"
                onClick={() => {
                  dismissPrompt(decision, surface, true);
                  onClose();
                }}
              >
                {t("common.never")}
              </button>
            </div>
          </div>
        }
      >
        {copy.body ? <p className="ada-t-body text-text-2">{copy.body}</p> : null}
        <p className="ada-t-caption mt-3 text-text-3">{t("common.free")}</p>
      </DialogContent>
    </Dialog>
  );
}
