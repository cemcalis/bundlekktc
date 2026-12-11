import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/ui/States";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { asLocale } from "../common/locale";
import { KisaDeck } from "./KisaDeck";

/** Server shell for /kisa: first 30 stories rendered from the API, the deck takes over on the client. */
export async function KisaPage({ locale }: { locale: string }) {
  const res = await settle(serverApi({ revalidate: 60, locale }).latest({ limit: 30 }));
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Parity.kisa" });
  if (!res.ok) return <ErrorState title={t("title")} text={t("empty")} />;
  return (
    <>
      {/* the deck is a full-screen client view: keep one real h1 in the server HTML for crawlers and screen readers */}
      <h1 className="sr-only">{t("title")}</h1>
      <KisaDeck initial={res.data} locale={locale} />
    </>
  );
}
