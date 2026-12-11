import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { HubView } from "@/features/hub/HubView";
import { loadDistrictHub } from "@/features/hub/loaders";
import { hubRobotsFor, parsePage } from "@/features/hub/paged";
import { FollowButton } from "@/features/profile/FollowButton";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 60;
type Props = PageProps<"/[locale]/ilce/[id]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const page = parsePage((await searchParams).page);
  const l = await loadDistrictHub(id, page, locale);
  return buildMetadata({
    seo: { ...l.meta.seo, robots: hubRobotsFor(page, l.items.length, l.meta.seo.robots) },
    path: l.meta.path,
    locale,
    page,
  });
}

export default async function DistrictPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  setRequestLocale(asLocale(locale));
  const page = parsePage((await searchParams).page);
  const [l, nav, t] = await Promise.all([
    loadDistrictHub(id, page, locale),
    getTranslations("Shell.nav"),
    getTranslations("Pages.hub"),
  ]);
  return (
    <HubView
      locale={locale}
      meta={l.meta}
      header={<FollowButton kind="district" refId={id} className="w-fit" />}
      kicker={t("district")}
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
