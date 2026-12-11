import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadTopicHub } from "@/features/hub/loaders";
import { hubRobotsFor, parsePage } from "@/features/hub/paged";
import { FollowButton } from "@/features/profile/FollowButton";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/konu/[slug]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  const page = parsePage((await searchParams).page);
  const l = await loadTopicHub(slug, page, locale);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: hubRobotsFor(page, l.items.length, l.meta.seo.robots) },
    path: l.meta.path,
    locale,
    page,
  });
}

export default async function TopicPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [l, nav, t] = await Promise.all([
    loadTopicHub(slug, page, locale),
    getTranslations("Shell.nav"),
    getTranslations("Pages.hub"),
  ]);
  return (
    <HubView
      locale={locale}
      meta={l.meta}
      header={<FollowButton kind="topic" refId={slug} className="w-fit" />}
      kicker={t("topic")}
      crumbs={[
        { name: nav("home"), path: "/" },
        { name: l.meta.title, path: l.meta.path },
      ]}
      page={page}
      hasNext={!!l.nextCursor}
      stories={l.items}
    />
  );
}
