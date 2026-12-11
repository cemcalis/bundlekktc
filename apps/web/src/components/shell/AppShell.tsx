import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { GrowthMount } from "@/features/growth/GrowthMount";
import { GrowthSlot } from "@/features/growth/GrowthSlot";
import { ReadingListRecorder } from "@/features/story/ReadingListRecorder";
import { MotionRoot } from "@/lib/motion/MotionRoot";
import { qrSvgFor } from "@/lib/qr";
import type { ShellConfig } from "@/lib/shell-config";
import type { ThemeMode } from "@/lib/theme";
import { AppDownloadBanner } from "./Banners";
import { EasyMount } from "./EasyMount";
import { ElectionBanner } from "./ElectionBanner";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { TabBar } from "./TabBar";

/**
 * Page chrome (DESIGN §10): skip link, election banner slot, header, widgets slot, `<main id>`,
 * footer, app-download banner slot. Pages render only their own content inside `children`.
 * `widgets` is the strip slot (default: nothing; the locale layout passes <FxStrip/>).
 */
export function AppShell({
  locale,
  theme,
  config,
  widgets,
  appStoreUrl,
  year,
  children,
}: {
  locale: string;
  theme: ThemeMode;
  config: ShellConfig;
  widgets?: ReactNode;
  appStoreUrl?: string;
  year: number;
  children: ReactNode;
}) {
  const t = useTranslations("Shell");
  return (
    <>
      <a href="#main" className="ada-skip-link">
        {t("skip")}
      </a>
      <MotionRoot />
      <ReadingListRecorder />
      <GrowthMount />
      <EasyMount />
      <ElectionBanner text={config.electionBanner} />
      <SiteHeader locale={locale} theme={theme} categories={config.categories} />
      {widgets}
      <main id="main" tabIndex={-1} className="min-h-[60dvh] outline-none">
        {children}
      </main>
      <GrowthSlot kind="footer" />
      <TabBar />
      <SiteFooter locale={locale} config={config} theme={theme} year={year} />
      <AppDownloadBanner href={appStoreUrl} qrSvg={appStoreUrl ? qrSvgFor(appStoreUrl) : undefined} />
    </>
  );
}
