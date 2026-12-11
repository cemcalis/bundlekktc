import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@/components/ui/States";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { Link } from "@/i18n/navigation";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { formatDate } from "@/lib/format";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/duzeltmeler">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.corrections" });
  return buildMetadata({
    title: t("title"),
    description: t("meta"),
    path: "/duzeltmeler",
    locale,
    indexable: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.corrections" });
  const res = await settle(serverApi({ revalidate: 300, tags: ["corrections"], locale }).corrections());
  const items = res.ok ? res.data.items : [];
  return (
    <PlainPage title={t("title")} lead={t("lead")} path="/duzeltmeler">
      {items.length === 0 ? (
        <EmptyState title={t("empty")} text={t("emptyText")} />
      ) : (
        <ul className="flex max-w-[78ch] flex-col divide-y divide-border rounded-lg ada-card">
          {items.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 p-4">
              <p className="ada-t-caption text-text-3">
                <time dateTime={c.correctedAt}>{formatDate(c.correctedAt, locale)}</time> ·{" "}
                {t(`kind.${c.subjectKind}`)}
              </p>
              <p className="ada-t-body">{c.summary}</p>
              {c.subjectPath ? (
                <Link href={c.subjectPath} className="ada-t-label-sm w-fit underline underline-offset-4">
                  {t("view")}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </PlainPage>
  );
}
