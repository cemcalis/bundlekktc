import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { asLocale } from "@/features/common/locale";
import { localizedPath } from "@/i18n/locales";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: true } };

/** /ozet -> the latest published edition (temporary redirect; the dated URL is the indexable one). */
export default async function Page({ params }: PageProps<"/[locale]/ozet">) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const res = await settle(serverApi({ revalidate: false, locale }).digest.today());
  const target = res.ok
    ? res.data.path
    : `/ozet/${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Nicosia" }).format(new Date())}/sabah`;
  redirect(localizedPath(target, locale));
}
