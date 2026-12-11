import { getTranslations, setRequestLocale } from "next-intl/server";
import { GonePage } from "@/features/common/GonePage";
import { asLocale } from "@/features/common/locale";
import { resolveStory } from "@/features/loaders";
import { ReaderView } from "@/features/reader/ReaderView";
import { toReaderData } from "@/features/reader/toReaderData";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/okuyucu/[slugId]">;

export async function generateMetadata({ params }: Props) {
  const { locale, slugId } = await params;
  const res = await resolveStory(slugId, locale);
  if (res.kind === "gone") return { robots: { index: false, follow: false }, title: { absolute: "410" } };
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Parity.reader" });
  return buildMetadata({
    title: res.data.headline.text,
    description: t("metaDescription"),
    path: `/okuyucu/${slugId}`,
    locale,
    noindex: true,
    seo: null,
  });
}

export default async function Page({ params }: Props) {
  const { locale, slugId } = await params;
  setRequestLocale(asLocale(locale));
  const res = await resolveStory(slugId, locale);
  if (res.kind === "gone") return <GonePage />;
  return <ReaderView data={toReaderData(res.data)} locale={locale} />;
}
