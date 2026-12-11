import { ExternalLink } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadSourceHub } from "@/features/hub/loaders";
import { hubRobotsFor, parsePage } from "@/features/hub/paged";
import { FollowButton } from "@/features/profile/FollowButton";
import { displayDomain } from "@/lib/format";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/kaynak/[id]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const page = parsePage((await searchParams).page);
  const { listing: l } = await loadSourceHub(id, page, locale);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: hubRobotsFor(page, l.items.length, l.meta.seo.robots) },
    path: l.meta.path,
    locale,
    page,
  });
}

export default async function SourcePage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [{ source, listing: l }, nav, t] = await Promise.all([
    loadSourceHub(id, page, locale),
    getTranslations("Shell.nav"),
    getTranslations("Pages.hub"),
  ]);
  return (
    <HubView
      locale={locale}
      meta={l.meta}
      kicker={t("source")}
      crumbs={[
        { name: nav("home"), path: "/" },
        { name: l.meta.title, path: l.meta.path },
      ]}
      page={page}
      hasNext={!!l.nextCursor}
      articles={l.items}
      header={
        <div className="flex flex-wrap items-center gap-4">
          <SourceBadge source={source} size="lg" />
          <a
            href={source.homepage}
            rel="noopener"
            className="ada-t-label inline-flex min-h-11 items-center gap-1.5 text-brand underline-offset-4 hover:underline"
          >
            {t("visitSite", { domain: displayDomain(source.homepage) })}
            <ExternalLink aria-hidden className="size-4" />
          </a>
          <FollowButton kind="source" refId={id} />
        </div>
      }
    />
  );
}
