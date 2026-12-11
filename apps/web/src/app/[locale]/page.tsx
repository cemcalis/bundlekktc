import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { HomePage } from "@/features/home/HomePage";
import { routing } from "@/i18n/routing";
import { REVALIDATE, tags } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { JsonLd, organizationNode, webSiteNode } from "@/lib/seo";
import { buildMetadata } from "@/lib/seo/metadata";
import { siteOrigin } from "@/lib/seo/site";
import { getShellConfig } from "@/lib/shell-config";

export const revalidate = 60;

export async function generateMetadata({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : "tr",
    namespace: "Home",
  });
  const m = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : "tr",
    namespace: "Meta",
  });
  return buildMetadata({
    title: t("title"),
    description: m("description"),
    descriptionFillers: [t("lead")],
    path: "/",
    locale,
    alternatesAll: true,
    seo: {
      title: t("title"),
      description: m("description"),
      robots: "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1",
      hreflang: [],
    },
  });
}

export default async function Page({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return null;
  setRequestLocale(asLocale(locale));
  const res = await settle(serverApi({ revalidate: REVALIDATE.home, tags: [tags.home()], locale }).home());
  const shell = await getShellConfig(locale);
  const origin = siteOrigin();
  return (
    <>
      <JsonLd
        nodes={[
          organizationNode(
            origin,
            Object.values(shell.socials).filter((u) => /^https?:\/\//.test(u)),
          ),
          webSiteNode(locale, origin),
        ]}
      />
      <HomePage feed={res.ok ? res.data : null} locale={locale} />
    </>
  );
}
