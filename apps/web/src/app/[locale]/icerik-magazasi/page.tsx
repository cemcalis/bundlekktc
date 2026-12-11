import { setRequestLocale } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { loadPackages, loadSources } from "@/features/catalog/api";
import { getCopy } from "@/features/catalog/copy";
import { StoreView } from "@/features/catalog/StoreView";
import { asLocale } from "@/features/common/locale";
import { PlainPage } from "@/features/common/PlainPage";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { breadcrumbNode, itemListNode } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/icerik-magazasi">;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const c = getCopy(locale);
  return buildMetadata({
    title: c.storeTitle,
    description: c.storeMeta,
    descriptionFillers: [c.storeLead],
    path: "/icerik-magazasi",
    locale,
    indexable: true,
    alternatesAll: true,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(asLocale(locale));
  const c = getCopy(locale);
  const [sources, packages] = await Promise.all([loadSources(locale), loadPackages(locale)]);
  return (
    <PlainPage title={c.storeTitle} lead={c.storeLead} path="/icerik-magazasi" wide>
      {sources && packages ? (
        <>
          <StoreView packages={packages.items} sources={sources.items} />
          <JsonLd
            nodes={[
              breadcrumbNode(
                [
                  { name: c.home, path: "/" },
                  { name: c.storeTitle, path: "/icerik-magazasi" },
                ],
                locale,
              ),
              itemListNode(
                c.packages,
                packages.items.map((p) => ({ name: p.name, path: p.path })),
                locale,
              ),
            ]}
          />
        </>
      ) : (
        <ApiDownState />
      )}
    </PlainPage>
  );
}
