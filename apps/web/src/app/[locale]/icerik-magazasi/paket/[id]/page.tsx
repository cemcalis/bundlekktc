import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { buttonClasses } from "@/components/ui/Button";
import { ApiDownState } from "@/components/ui/States";
import { loadPackage } from "@/features/catalog/api";
import { getCopy } from "@/features/catalog/copy";
import { PackageFollowButton } from "@/features/catalog/PackageFollowButton";
import { PackageIcon } from "@/features/catalog/PackageIcon";
import { SourceTile } from "@/features/catalog/SourceTile";
import { asLocale } from "@/features/common/locale";
import { Link } from "@/i18n/navigation";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { breadcrumbNode, itemListNode } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;
type Props = PageProps<"/[locale]/icerik-magazasi/paket/[id]">;

export async function generateMetadata({ params }: Props) {
  const { locale, id } = await params;
  const pkg = await loadPackage(id, locale);
  const c = getCopy(locale);
  if (!pkg)
    return buildMetadata({
      title: c.storeTitle,
      description: c.storeMeta,
      path: `/icerik-magazasi/paket/${id}`,
      locale,
      noindex: true,
    });
  return buildMetadata({
    title: `${pkg.name} | ${c.storeTitle}`,
    description: pkg.description,
    descriptionFillers: [c.storeMeta],
    path: pkg.path,
    locale,
    indexable: true,
    alternatesAll: true,
  });
}

export default async function PackagePage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(asLocale(locale));
  const c = getCopy(locale);
  const pkg = await loadPackage(id, locale);
  if (!pkg) {
    // unknown id and a dead API look the same from here; the API 404 is cheap to tell apart
    const res = await fetch(
      `${(process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "")}/v1/catalog/packages/${encodeURIComponent(id)}`,
      {
        signal: AbortSignal.timeout(3000),
        next: { revalidate: 60 },
      },
    ).catch(() => null);
    if (res?.status === 404) notFound();
    return (
      <div className="ada-container py-10">
        <ApiDownState />
      </div>
    );
  }
  return (
    <div className="ada-container flex flex-col gap-8 py-6 md:py-10">
      <Breadcrumbs
        items={[
          { name: c.home, path: "/" },
          { name: c.breadcrumbStore, path: "/icerik-magazasi" },
          { name: pkg.name, path: pkg.path },
        ]}
      />
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <PackageIcon icon={pkg.icon} className="size-14 rounded-lg [&>svg]:size-7" />
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="ada-t-h1 text-balance">{pkg.name}</h1>
            <p className="ada-t-body-lg max-w-[62ch] text-text-2">{pkg.description}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PackageFollowButton packageId={pkg.id} follows={pkg.follows} size="md" />
          <Link href="/icerik-magazasi" className={buttonClasses({ variant: "ghost" })}>
            {c.back}
          </Link>
        </div>
      </header>

      {pkg.sources.length > 0 ? (
        <section aria-labelledby="pk-src" className="flex flex-col gap-3">
          <h2 id="pk-src" className="ada-t-h2">
            {c.packageSources}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pkg.sources.map((s) => (
              <li key={s.id}>
                <SourceTile source={s} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pkg.topics.length + pkg.districts.length + pkg.categories.length > 0 ? (
        <section aria-labelledby="pk-topics" className="flex flex-col gap-3">
          <h2 id="pk-topics" className="ada-t-h2">
            {c.packageTopics} · {c.packageAreas}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {pkg.topics.map((t) => (
              <li key={t.slug}>
                <Link
                  href={t.path}
                  className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 text-sm font-semibold hover:bg-bg-sunken"
                >
                  {t.name}
                </Link>
              </li>
            ))}
            {pkg.districts.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/ilce/${d.id}`}
                  className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 text-sm font-semibold hover:bg-bg-sunken"
                >
                  {d.name}
                </Link>
              </li>
            ))}
            {pkg.categories.map((x) => (
              <li key={x.slug}>
                <Link
                  href={`/${x.slug}`}
                  className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 text-sm font-semibold hover:bg-bg-sunken"
                >
                  {x.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <JsonLd
        nodes={[
          breadcrumbNode(
            [
              { name: c.home, path: "/" },
              { name: c.breadcrumbStore, path: "/icerik-magazasi" },
              { name: pkg.name, path: pkg.path },
            ],
            locale,
          ),
          itemListNode(
            pkg.name,
            pkg.sources.map((s) => ({ name: s.name, path: s.path })),
            locale,
          ),
        ]}
      />
    </div>
  );
}
