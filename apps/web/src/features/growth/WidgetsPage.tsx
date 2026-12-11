"use client";

import {
  AppWindow,
  Check,
  Download,
  Hand,
  LayoutGrid,
  MousePointerClick,
  MoveRight,
  Plus,
  SquarePlus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Button, ExternalButtonLink } from "@/components/ui/Button";
import { appDownloadUrl, promptInstall, useWebEnv } from "./env";
import { HowTo } from "./HowTo";
import { InstallGuide } from "./PromptView";
import { WidgetPreviews } from "./WidgetPreviews";

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="ada-card flex flex-col gap-3 rounded-lg p-4 md:p-5">
      <h2 id={id} className="ada-t-h3">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** /ayarlar/widget: install guides (iOS, Android, browser) and live previews of every widget. */
export function WidgetsPage() {
  const t = useTranslations("Growth.widgetsPage");
  const ti = useTranslations("Growth.install");
  const env = useWebEnv();
  const app = appDownloadUrl();
  const [guide, setGuide] = useState(false);
  const step = (n: number) => t("stepLabel", { n });
  return (
    <div className="flex flex-col gap-6">
      <WidgetPreviews />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Block id="gw-ios" title={t("iosTitle")}>
          <HowTo
            stepLabel={step}
            animLabel={t("animLabel")}
            steps={[
              { icon: Hand, text: t("iosStep1") },
              { icon: Plus, text: t("iosStep2") },
              { icon: LayoutGrid, text: t("iosStep3") },
              { icon: SquarePlus, text: t("iosStep4") },
            ]}
          />
          <p className="ada-t-body-sm text-text-2">{t("iosLock")}</p>
        </Block>
        <Block id="gw-android" title={t("androidTitle")}>
          <HowTo
            stepLabel={step}
            animLabel={t("animLabel")}
            steps={[
              { icon: Hand, text: t("androidStep1") },
              { icon: LayoutGrid, text: t("androidStep2") },
              { icon: MoveRight, text: t("androidStep3") },
            ]}
          />
          <p className="ada-t-body-sm text-text-2">{t("androidHub")}</p>
        </Block>
        <Block id="gw-web" title={t("webTitle")}>
          {env.standalone ? (
            <p className="ada-t-body flex items-center gap-2">
              <Check aria-hidden className="size-5 text-success" />
              {t("webInstalled")}
            </p>
          ) : (
            <>
              <p className="ada-t-body text-text-2">{t("webStep")}</p>
              {env.canInstall ? (
                <Button
                  icon={<Download aria-hidden className="size-4" />}
                  onClick={() => void promptInstall()}
                >
                  {ti("cta")}
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    icon={<MousePointerClick aria-hidden className="size-4" />}
                    onClick={() => setGuide((g) => !g)}
                    aria-expanded={guide}
                  >
                    {ti("guide")}
                  </Button>
                  {guide ? <InstallGuide ios={env.iosSafari} /> : null}
                </>
              )}
            </>
          )}
        </Block>
        {app ? (
          <Block id="gw-app" title={t("appTitle")}>
            <p className="ada-t-body text-text-2">{t("appBody")}</p>
            <ExternalButtonLink href={app} icon={<AppWindow aria-hidden className="size-4" />}>
              {t("appTitle")}
            </ExternalButtonLink>
          </Block>
        ) : null}
      </div>
    </div>
  );
}
