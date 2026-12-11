import { type ArticleDetail, findDistrict } from "@ada/shared";
import { Layers } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ArticleCard } from "@/components/story/ArticleCard";
import { Headline } from "@/components/story/Headline";
import { KeyPoints } from "@/components/story/KeyPoints";
import { Kicker } from "@/components/story/Kicker";
import { AiLabel } from "@/components/ui/AiLabel";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ChipLink } from "@/components/ui/Chip";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { formatDateTime } from "@/lib/format";
import { absoluteUrl } from "@/lib/seo/site";
import { OutboundCta } from "../common/OutboundCta";
import { ShareButton } from "../common/ShareButton";
import { LikeButton } from "../engage/LikeButton";
import { TranslationBox } from "../engage/TranslationBox";
import { FollowButton } from "../profile/FollowButton";
import { SaveButton } from "../profile/SaveButton";

/** Article page (DESIGN §10.2): one h1, summary lead, own-words body, key points, 2 CTAs, related, internal links. */
export async function ArticlePage({ article: a, locale }: { article: ArticleDetail; locale: string }) {
  const t = await getTranslations("Pages.article");
  const s = await getTranslations("story");
  const nav = await getTranslations("Shell.nav");
  const e = await getTranslations("Engage");
  const uiLang = locale === "tr" ? "tr" : "en";
  const aiOk = a.summary.state === "ok";
  const evidence = Object.fromEntries(
    a.keyPoints
      .flatMap((k) => k.evidence)
      .map((id) => [
        id,
        { source: a.source, title: a.headline.original, excerpt: a.excerpt || undefined, path: a.path },
      ]),
  );
  const crumbs = a.breadcrumbs.map((c, i) => (i === 0 ? { ...c, name: nav("home") } : c));
  const cta = (
    <OutboundCta
      ctaUrl={a.outbound.ctaUrl}
      domain={a.outbound.domain}
      rel={a.outbound.rel}
      sourceName={a.source.name}
    />
  );

  return (
    <article className="ada-container flex flex-col gap-6 py-4 md:py-6">
      <Breadcrumbs items={crumbs} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 lg:mx-0">
          <header className="flex flex-col gap-3">
            <Kicker category={a.category} locale={locale} />
            <Headline headline={a.headline} as="h1" toggle="link" className="ada-t-h1 text-balance" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-text-2">
              <a href={a.outbound.ctaUrl} rel={a.outbound.rel} target="_blank" className="relative z-10">
                <SourceBadge source={a.source} size="lg" />
              </a>
              <time dateTime={a.publishedAt} className="ada-t-label-sm tabular-nums">
                {formatDateTime(a.publishedAt, locale)}
              </time>
              {a.author ? (
                a.authorKey ? (
                  <Link
                    href={`/yazar/${a.authorKey}`}
                    className="ada-t-label-sm inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                  >
                    {e("byAuthor", { name: a.author })}
                  </Link>
                ) : (
                  <span className="ada-t-label-sm">{e("byAuthor", { name: a.author })}</span>
                )
              ) : null}
              {a.story ? (
                <Link
                  href={a.story.path}
                  className="ada-t-label-sm inline-flex items-center gap-1 text-brand underline-offset-4 hover:underline"
                >
                  <Layers aria-hidden className="size-3.5" />
                  {s("sourceCount", { count: a.story.sourceCount })}
                </Link>
              ) : null}
            </div>
          </header>

          {a.lang !== uiLang ? (
            <TranslationBox
              articleRef={a.shortId}
              target={uiLang}
              lang={a.lang}
              original={{ headline: a.headline.original, excerpt: a.excerpt }}
            />
          ) : null}

          <figure className="-mx-4 flex flex-col gap-2 sm:mx-0">
            <ImageWithFallback
              image={a.image}
              category={a.category}
              alt={a.image?.alt ?? a.headline.text}
              priority
              ratio="16 / 9"
              sizes="(min-width: 1024px) 720px, 100vw"
              className="sm:rounded-lg"
              rounded={false}
            />
            {a.image?.credit ? (
              <figcaption className="ada-t-caption px-4 text-text-3 sm:px-0">
                {t("imageCredit", { credit: a.image.credit })}
              </figcaption>
            ) : null}
          </figure>

          <section aria-labelledby="a-summary" className="rounded-lg bg-brand-soft p-5 text-brand-soft-text">
            <div className="mb-2 flex items-center gap-2">
              <h2 id="a-summary" className="ada-t-label">
                {s("summaryHeading")}
              </h2>
              {aiOk ? <AiLabel label={a.summary.label} compact /> : null}
            </div>
            <p className="ada-t-lead">{a.summary.text ?? a.excerpt}</p>
            {a.summary.state === "refused" ? (
              <p className="ada-t-body-sm mt-2 opacity-80">{t("thin")}</p>
            ) : null}
          </section>

          {a.body.length > 0 ? (
            <section aria-label={t("bodyLabel")} className="ada-reading flex flex-col gap-4">
              {a.body.map((p) => (
                <p key={p.slice(0, 48)} className="ada-t-body-lg">
                  {p}
                </p>
              ))}
            </section>
          ) : null}

          {a.keyPoints.length > 0 ? (
            <KeyPoints points={a.keyPoints} evidence={evidence} heading={t("keyPoints")} />
          ) : null}

          {a.story ? (
            <Link
              href={a.story.path}
              className="ada-press flex flex-col gap-1 rounded-lg ada-card p-4 shadow-e1 hover:border-border-strong"
            >
              <span className="ada-t-overline text-text-3">{s("partOf")}</span>
              <span className="font-display text-lg leading-snug font-semibold text-balance">
                {a.story.headline}
              </span>
              <span className="ada-t-label-sm text-brand">
                {s("sourceCount", { count: a.story.sourceCount })}
              </span>
            </Link>
          ) : null}

          {cta}

          <div className="flex flex-wrap items-center gap-2">
            <ShareButton
              url={absoluteUrl(a.path, locale)}
              title={a.headline.text}
              source={a.source.name}
              shortId={a.story?.shortId}
            />
            <LikeButton subject="article" shortId={a.shortId} />
            <SaveButton subject="article" shortId={a.shortId} tone="raised" surface="article" />
            {a.authorKey ? <FollowButton kind="author" refId={a.authorKey} /> : null}
            <Link
              href="/icerik-kaldirma-ve-telif"
              className="ada-t-label-sm inline-flex min-h-11 items-center px-3 text-text-2 underline-offset-4 hover:underline"
            >
              {t("report")}
            </Link>
          </div>
          <p className="ada-t-caption max-w-[62ch] text-text-3">{t("rights", { source: a.source.name })}</p>
          {a.correction ? (
            <p
              role="note"
              className="ada-t-body-sm rounded-md border border-warning bg-warning-soft p-3 text-warning"
            >
              {a.correction.note}
            </p>
          ) : null}
        </div>

        <aside aria-label={t("aside")} className="flex flex-col gap-6">
          <nav aria-label={t("explore")} className="flex flex-col gap-3">
            <h2 className="ada-t-h3">{t("explore")}</h2>
            <ul className="flex flex-wrap gap-2">
              <li>
                <ChipLink href={`/${a.category}`}>{categoryLabel(a.category, locale)}</ChipLink>
              </li>
              <li>
                <ChipLink href={`/kaynak/${a.source.id}`}>{a.source.shortName}</ChipLink>
              </li>
              {a.topics.map((tp) => (
                <li key={tp.slug}>
                  <ChipLink href={tp.path}>{tp.name}</ChipLink>
                </li>
              ))}
              {a.districts.map((d) => (
                <li key={d}>
                  <ChipLink href={`/ilce/${d}`}>
                    {locale === "tr" ? (findDistrict(d)?.tr ?? d) : (findDistrict(d)?.en ?? d)}
                  </ChipLink>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>

      {a.related.length > 0 ? (
        <section aria-labelledby="a-related" className="flex flex-col gap-4 pt-4">
          <h2 id="a-related" className="ada-t-h2">
            {t("related")}
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {a.related.slice(0, 6).map((r) => (
              <li key={r.shortId} className="flex">
                <ArticleCard article={r} locale={locale} className="w-full" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
