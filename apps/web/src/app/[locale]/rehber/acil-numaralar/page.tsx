import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { emergencyMeta, EmergencyView as View } from "@/features/rehber/EmergencyView";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 600;
type Props = PageProps<"/[locale]/rehber/acil-numaralar">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const m = await emergencyMeta(locale);
  return buildMetadata({
    ...m,
    path: "/rehber/acil-numaralar",
    locale,
    indexable: true,
    alternatesAll: true,
    og: { kind: "rehber", id: "gunluk" },
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  return <View locale={locale} />;
}
