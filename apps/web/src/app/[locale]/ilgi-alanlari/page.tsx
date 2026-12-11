import { setRequestLocale } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { loadSuggestions } from "@/features/catalog/api";
import { getCopy } from "@/features/catalog/copy";
import { InterestsFlow } from "@/features/catalog/InterestsFlow";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/ilgi-alanlari">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const c = getCopy(locale);
  return buildMetadata({
    title: c.onbTitle,
    description: c.onbMeta,
    path: "/ilgi-alanlari",
    locale,
    noindex: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const c = getCopy(locale);
  const initial = await loadSuggestions(locale);
  return (
    <PlainPage title={c.onbTitle} lead={c.onbLead} path="/ilgi-alanlari">
      {initial ? <InterestsFlow initial={initial} /> : <ApiDownState />}
    </PlainPage>
  );
}
