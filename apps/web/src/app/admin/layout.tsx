// biome-ignore-all lint/security/noDangerouslySetInnerHtml: static inline pre-paint theme script (constant string)
import { brand } from "@ada/shared";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { LANG_COOKIE, parseLang } from "@/features/admin/lang";
import { AdminProvider } from "@/features/admin/runtime";
import { fontClassName } from "@/lib/fonts";
import {
  colorSchemeFor,
  dataThemeFor,
  parseThemeMode,
  THEME_COOKIE,
  themeColorFor,
  themeInitScript,
} from "@/lib/theme";
import "../globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: `${brand.name} Yönetim`, template: `%s | ${brand.name} Yönetim` },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export async function generateViewport(): Promise<Viewport> {
  const mode = parseThemeMode((await cookies()).get(THEME_COOKIE)?.value);
  return {
    width: "device-width",
    initialScale: 1,
    colorScheme: colorSchemeFor(mode),
    themeColor: themeColorFor(mode),
  };
}

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const mode = parseThemeMode(jar.get(THEME_COOKIE)?.value);
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  return (
    <html
      lang={lang}
      dir="ltr"
      data-theme={dataThemeFor(mode)}
      className={fontClassName}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="ada-calm min-h-dvh bg-bg text-[0.9375rem] text-text-1">
        <AdminProvider lang={lang}>{children}</AdminProvider>
      </body>
    </html>
  );
}
