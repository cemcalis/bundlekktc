// biome-ignore-all lint/security/noDangerouslySetInnerHtml: static inline pre-paint theme script and JSON-LD built from trusted constants
import { brand } from "@ada/shared";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { FxStrip } from "@/components/shell/FxStrip";
import { LanguageHint } from "@/components/shell/LanguageHint";
import { ToastProvider } from "@/components/ui/Toast";
import { densityInitScript } from "@/features/home/density";
import { ProfileProvider } from "@/features/profile/ProfileProvider";
import { SwBridge } from "@/features/push/SwBridge";
import { PwaRegister } from "@/features/pwa/PwaRegister";
import { easyInitScript } from "@/features/settings/easy-mode";
import { textInitScript } from "@/features/story/text-size";
import { dirOf } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { QueryProvider } from "@/lib/api/query-provider";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";
import { fontClassName } from "@/lib/fonts";
import { getShellConfig } from "@/lib/shell-config";
import {
  colorSchemeFor,
  dataThemeFor,
  parseThemeMode,
  THEME_COOKIE,
  themeColorFor,
  themeInitScript,
} from "@/lib/theme";
import "../globals.css";
import "@/styles/easy.css";
import "@/styles/perf.css";

const GLASS_LITE_SCRIPT =
  "try{var n=navigator,c=n.connection;if((n.deviceMemory&&n.deviceMemory<=4)||(n.hardwareConcurrency&&n.hardwareConcurrency<=4)||(c&&c.saveData))document.documentElement.setAttribute('data-glass','lite')}catch(e){}";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

async function themeMode() {
  const jar = await cookies();
  return parseThemeMode(jar.get(THEME_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
  const mode = await themeMode();
  return {
    width: "device-width",
    initialScale: 1,
    colorScheme: colorSchemeFor(mode),
    themeColor: themeColorFor(mode),
  };
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : "tr",
    namespace: "Meta",
  });
  const origin = process.env.ADA_PUBLIC_URL ?? `https://${brand.domain}`;
  return {
    metadataBase: new URL(origin),
    title: { default: brand.name, template: `%s | ${brand.name}` },
    description: t("description"),
    applicationName: brand.name,
    alternates: {
      types: {
        "application/rss+xml": "/feed/all.rss",
        "application/atom+xml": "/feed/all.atom",
        "application/feed+json": "/feed/all.json",
      },
    },
    icons: {
      icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [mode, config, allMessages] = await Promise.all([themeMode(), getShellConfig(locale), getMessages()]);
  const messages = pickMessages(allMessages as Record<string, unknown>, CLIENT_NAMESPACES);

  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      data-theme={dataThemeFor(mode)}
      className={fontClassName}
      suppressHydrationWarning
    >
      <head>
        {/* Pre-paint theme sync: runs before first paint, static string. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* Low-end touch devices (<= 4 GB or <= 4 cores, or Save-Data) get opaque chips instead of many small backdrop blurs. Static string. */}
        <script dangerouslySetInnerHTML={{ __html: GLASS_LITE_SCRIPT }} />
        {/* Kolay mod (senior mode): copies the ada-easy cookie into <html data-easy*> before first paint. Static string. */}
        <script dangerouslySetInnerHTML={{ __html: easyInitScript }} />
        {/* Feed density (Kartlar / Liste): copies the ada-density cookie into <html data-density> before first paint. Static string. */}
        <script dangerouslySetInnerHTML={{ __html: densityInitScript }} />
        {/* Reading size (Yazı boyutu on stories): cookie -> <html data-text> before first paint. Static string. */}
        <script dangerouslySetInnerHTML={{ __html: textInitScript }} />
      </head>
      <body>
        <NextIntlClientProvider messages={messages}>
          <QueryProvider>
            <ToastProvider>
              <ProfileProvider locale={locale}>
                <PwaRegister />
                <SwBridge />
                <LanguageHint />
                <AppShell
                  locale={locale}
                  theme={mode}
                  config={config}
                  widgets={<FxStrip locale={locale} />}
                  appStoreUrl={process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || undefined}
                  year={new Date().getUTCFullYear()}
                >
                  {children}
                </AppShell>
              </ProfileProvider>
            </ToastProvider>
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
