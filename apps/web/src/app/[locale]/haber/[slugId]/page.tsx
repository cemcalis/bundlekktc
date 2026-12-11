import { getTranslations, setRequestLocale } from "next-intl/server";
import { GonePage } from "@/features/common/GonePage";
import { asLocale } from "@/features/common/locale";
import { resolveStory } from "@/features/loaders";
import { StoryPage } from "@/features/story/StoryPage";
import { categoryLabel } from "@/lib/categories";
import { JsonLd } from "@/lib/seo";
import { storyJsonLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/haber/[slugId]">;

export async function generateMetadata({ params }: Props) {
  const { locale, slugId } = await params;
  const res = await resolveStory(slugId, locale);
  if (res.kind === "gone") return { robots: { index: false, follow: false }, title: { absolute: "410" } };
  const s = res.data;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Meta" });
  return buildMetadata({
    seo: s.seo,
    path: s.path,
    locale,
    type: "article",
    og: { kind: "story", id: s.shortId },
    publishedTime: s.firstPublishedAt,
    modifiedTime: s.updatedAt,
    section: categoryLabel(s.category, locale),
    descriptionFillers: [s.teaser, t("description")],
  });
}

export default async function Page({ params }: Props) {
  const { locale, slugId } = await params;
  setRequestLocale(asLocale(locale));
  const res = await resolveStory(slugId, locale);
  if (res.kind === "gone") return <GonePage />;
  const s = res.data;
  const nav = await getTranslations({ locale: asLocale(locale), namespace: "Shell.nav" });
  return (
    <>
      <JsonLd nodes={storyJsonLd(s, locale, categoryLabel(s.category, locale), nav("home"))} />
      <StoryPage story={s} locale={locale} />
    </>
  );
}
