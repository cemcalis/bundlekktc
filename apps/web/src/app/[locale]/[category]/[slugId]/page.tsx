import { isCategorySlug } from "@ada/shared";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArticlePage } from "@/features/article/ArticlePage";
import { GonePage } from "@/features/common/GonePage";
import { asLocale } from "@/features/common/locale";
import { resolveArticle } from "@/features/loaders";
import { categoryLabel } from "@/lib/categories";
import { JsonLd } from "@/lib/seo";
import { articleJsonLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/[category]/[slugId]">;

export async function generateMetadata({ params }: Props) {
  const { locale, category, slugId } = await params;
  if (!isCategorySlug(category)) return {};
  const res = await resolveArticle(category, slugId, locale);
  if (res.kind === "gone") return { robots: { index: false, follow: false }, title: { absolute: "410" } };
  const a = res.data;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Meta" });
  return buildMetadata({
    seo: a.seo,
    path: a.path,
    locale,
    type: "article",
    og: { kind: "article", id: a.shortId },
    publishedTime: a.publishedAt,
    modifiedTime: a.updatedAt,
    section: categoryLabel(a.category, locale),
    descriptionFillers: [a.excerpt, t("description")],
  });
}

export default async function Page({ params }: Props) {
  const { locale, category, slugId } = await params;
  if (!isCategorySlug(category)) notFound();
  setRequestLocale(asLocale(locale));
  const res = await resolveArticle(category, slugId, locale);
  if (res.kind === "gone") return <GonePage />;
  const a = res.data;
  const nav = await getTranslations({ locale: asLocale(locale), namespace: "Shell.nav" });
  return (
    <>
      <JsonLd nodes={articleJsonLd(a, locale, categoryLabel(a.category, locale), nav("home"))} />
      <ArticlePage article={a} locale={locale} />
    </>
  );
}
