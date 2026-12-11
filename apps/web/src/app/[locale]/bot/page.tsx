import { brand } from "@ada/shared";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { PROSE } from "@/features/legal/LegalPage";
import { Link } from "@/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

type Props = PageProps<"/[locale]/bot">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.bot" });
  return buildMetadata({
    title: t("title"),
    description: t("meta", { brand: brand.name }),
    path: "/bot",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.bot" });
  return (
    <PlainPage title={t("title")} lead={t("lead", { brand: brand.name })} path="/bot">
      <div className={`${PROSE} max-w-[68ch]`}>
        <h2>{t("h1")}</h2>
        <p>{t("p1")}</p>
        <p>{t("p2")}</p>
        <p>{t("p3")}</p>
        <p>
          <b>{t("ua")}:</b> <code>AdaBot</code>
        </p>
        <h2>{t("h2")}</h2>
        <p>{t("block")}</p>
        <pre className="overflow-x-auto rounded-md bg-bg-sunken p-4 ada-t-body-sm">
          <code>{"User-agent: AdaBot\nDisallow: /"}</code>
        </pre>
        <p>{t("blockAlt")}</p>
        <h2>{t("h3")}</h2>
        <p>
          {t("contact")} <Link href="/yayinci-basvuru">/yayinci-basvuru</Link>
        </p>
      </div>
    </PlainPage>
  );
}
