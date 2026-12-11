import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { SettingsPanel } from "@/features/profile/SettingsPanel";
import { buildMetadata } from "@/lib/seo/metadata";
import { parseThemeMode, THEME_COOKIE } from "@/lib/theme";

type Props = PageProps<"/[locale]/ayarlar">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.me" });
  return buildMetadata({
    title: t("settingsTitle"),
    description: t("settingsMeta"),
    path: "/ayarlar",
    locale,
    noindex: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.me" });
  const theme = parseThemeMode((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <PlainPage title={t("settingsTitle")} path="/ayarlar">
      <SettingsPanel theme={theme} />
    </PlainPage>
  );
}
