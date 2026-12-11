import { getTranslations, setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { ReaderLink } from "@/features/reader/ReaderLink";
import { Link } from "@/i18n/navigation";
import { REVALIDATE } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 120;
type Props = PageProps<"/[locale]/okuyucu">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Engage" });
  return buildMetadata({
    title: t("readerTitle"),
    description: t("readerLead"),
    path: "/okuyucu",
    locale,
    noindex: true,
    seo: null,
  });
}

/** Entry point for Reader mode: pick a fresh story, read it in the clean typography view. */
export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations("Engage");
  const res = await settle(serverApi({ revalidate: REVALIDATE.hub, locale }).latest({ limit: 20 }));
  const items = res.ok ? res.data.items : [];
  return (
    <div className="ada-container py-6">
      <header className="mb-6 max-w-2xl">
        <h1 className="ada-t-h1">{t("readerTitle")}</h1>
        <p className="ada-t-body-lg mt-2 text-text-2">{t("readerLead")}</p>
      </header>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.map((s) => (
          <li key={s.shortId} className="flex flex-col items-start gap-2 rounded-lg ada-card p-4">
            <Link href={s.path} className="ada-t-h3 text-balance hover:underline">
              {s.headline.text}
            </Link>
            <ReaderLink slugId={s.path.split("/").pop() ?? s.shortId} />
          </li>
        ))}
      </ul>
    </div>
  );
}
