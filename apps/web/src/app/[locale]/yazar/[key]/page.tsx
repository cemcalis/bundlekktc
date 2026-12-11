import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadAuthorHub } from "@/features/hub/loaders";
import { parsePage } from "@/features/hub/paged";
import { FollowButton } from "@/features/profile/FollowButton";
import { MuteButton } from "@/features/profile/MuteButton";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/yazar/[key]">;

/** Author pages follow the same rule as search: useful for readers, never indexed (thin, personal names). */
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, key } = await params;
  const page = parsePage((await searchParams).page);
  const { listing: l } = await loadAuthorHub(key, page, locale);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: "noindex,follow" },
    path: l.meta.path,
    locale,
    page,
  });
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { locale, key } = await params;
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [{ author, listing: l }, nav, t] = await Promise.all([
    loadAuthorHub(key, page, locale),
    getTranslations("Shell.nav"),
    getTranslations("Engage"),
  ]);
  return (
    <HubView
      locale={locale}
      meta={{ ...l.meta, title: t("authorPage", { name: author.name }) }}
      kicker={t("authorKicker")}
      crumbs={[
        { name: nav("home"), path: "/" },
        { name: author.name, path: l.meta.path },
      ]}
      page={page}
      hasNext={!!l.nextCursor}
      articles={l.items}
      header={
        <div className="flex flex-wrap items-center gap-3">
          {author.sourceName ? <span className="ada-t-label text-text-2">{author.sourceName}</span> : null}
          <FollowButton kind="author" refId={author.key} />
          <MuteButton kind="author" refId={author.key} />
        </div>
      }
    />
  );
}
