import { findDistrict, type StoryDetail } from "@ada/shared";
import { BadgeCheck, ChevronDown, ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ViewTransition } from "react";
import { ContentLangNote, trContent } from "@/components/story/ContentLang";
import { CoverageComparison } from "@/components/story/CoverageComparison";
import { Headline } from "@/components/story/Headline";
import { KeyPoints } from "@/components/story/KeyPoints";
import { Kicker } from "@/components/story/Kicker";
import { ReadAloudButton } from "@/components/story/ReadAloudButton";
import { StoryCard } from "@/components/story/StoryCard";
import { Timeline } from "@/components/story/Timeline";
import { AiLabel } from "@/components/ui/AiLabel";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ChipLink } from "@/components/ui/Chip";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { StoryGrowthHint } from "@/features/growth/story-context";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { formatDateTime } from "@/lib/format";
import { absoluteUrl } from "@/lib/seo/site";
import { HeadlineTransparency } from "../clickbait/HeadlineTransparency";
import { OutboundCta } from "../common/OutboundCta";
import { ShareButton } from "../common/ShareButton";
import { LikeButton } from "../engage/LikeButton";
import { SaveButton } from "../profile/SaveButton";
import { PushOptIn } from "../push/PushOptIn";
import { ReaderLink } from "../reader/ReaderLink";
import { StoryActionBar } from "./StoryActionBar";
import { StoryNav } from "./StoryNav";

/** Story page (DESIGN §10.3): multi-source hub with synthesis, timeline, sources + first reporter, comparison. */
export async function StoryPage({ story: s, locale }: { story: StoryDetail; locale: string }) {
  const t = await getTranslations("Pages.story");
  const st = await getTranslations("story");
  const ai = await getTranslations("ai");
  const nav = await getTranslations("Shell.nav");
  const first = s.sources.find((x) => x.isFirst) ?? s.sources[0];
  const aiOk = s.summary.state === "ok";
  const evidence = Object.fromEntries(
    s.sources.map((x) => [
      x.article.shortId,
      {
        source: x.source,
        title: x.article.headline.original,
        excerpt: x.article.excerpt || undefined,
        path: x.article.path,
      },
    ]),
  );
  const crumbs = s.breadcrumbs.map((c, i) => (i === 0 ? { ...c, name: nav("home") } : c));
  const rows = s.sources.map((x) => ({
    source: x.source,
    publisherHeadline: x.article.headline.original,
    neutralHeadline: x.article.headline.text,
    path: x.article.path,
    publishedAt: x.article.publishedAt,
    isFirst: x.isFirst,
  }));

  return (
    <article className="ada-container flex flex-col gap-6 py-4 md:py-6">
      <span aria-hidden className="ada-progress" />
      <StoryGrowthHint hasTimeline={s.timeline.length > 0} />
      <StoryActionBar
        shortId={s.shortId}
        url={absoluteUrl(s.path, locale)}
        title={s.headline.text}
        source={first?.source.name ?? ""}
      />
      <Breadcrumbs items={crumbs} />
      <StoryNav path={s.path} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7 lg:mx-0">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Kicker category={s.category} locale={locale} />
              <span className="ada-t-label-sm text-text-2">
                {st("sourceCount", { count: s.sourceCount })}
              </span>
              <time dateTime={s.updatedAt} className="ada-t-label-sm text-text-3 tabular-nums">
                {st("updated")} {formatDateTime(s.updatedAt, locale)}
              </time>
            </div>
            <Headline headline={s.headline} as="h1" toggle="segmented" className="ada-t-h1 text-balance" />
            <HeadlineTransparency headline={s.headline} shortId={s.shortId} />
          </header>

          <figure className="-mx-4 flex flex-col gap-2 sm:mx-0">
            <ViewTransition name={`story-${s.shortId}`} share="ada-morph" default="none">
              <ImageWithFallback
                image={s.image}
                category={s.category}
                alt={s.image?.alt ?? s.headline.text}
                priority
                ratio="16 / 9"
                sizes="(min-width: 1024px) 720px, 100vw"
                className="sm:rounded-xl sm:shadow-e2"
                rounded={false}
              />
            </ViewTransition>
            {s.image?.credit ? (
              <figcaption className="ada-t-caption px-4 text-text-3 sm:px-0">
                {t("imageCredit", { credit: s.image.credit })}
              </figcaption>
            ) : null}
          </figure>

          {s.electionNotice ? (
            <p role="note" className="ada-t-body-sm rounded-md border border-info bg-info-soft p-3 text-info">
              {s.electionNotice}
            </p>
          ) : null}

          {/* Dinle: Web Speech API, reads only our own headline, summary and key points (big block in Kolay mod) */}
          <ReadAloudButton
            text={[s.headline.text, s.summary.text ?? s.teaser, ...s.keyPoints.map((k) => k.text)]
              .filter(Boolean)
              .join(". ")}
          />

          <section
            aria-labelledby="s-summary"
            style={{ "--glass-accent": "var(--ada-brand)" } as React.CSSProperties}
            className="ada-glass rounded-xl p-5 text-text-1"
          >
            <div className="mb-2 flex items-center gap-2">
              <h2 id="s-summary" className="ada-t-label">
                {st("summaryHeading")}
              </h2>
              {aiOk ? <AiLabel label={s.summary.label} compact /> : null}
            </div>
            <p className="ada-t-lead" {...trContent(locale)}>
              {s.summary.text ?? s.teaser}
            </p>
            <div className="mt-3 empty:hidden">
              <ContentLangNote locale={locale} />
            </div>
            {s.summary.state === "refused" ? (
              <p className="ada-t-body-sm mt-2 opacity-80">{t("thin")}</p>
            ) : null}
          </section>

          {s.whyItMatters?.text ? (
            <section aria-labelledby="s-why" className="ada-glass ada-glass-thick rounded-xl p-5">
              <div className="mb-2 flex items-center gap-2">
                <h2 id="s-why" className="ada-t-label">
                  {ai("whyItMatters")}
                </h2>
                {s.whyItMatters.state === "ok" ? <AiLabel label={s.whyItMatters.label} compact /> : null}
              </div>
              <p className="ada-t-body-lg text-text-1" {...trContent(locale)}>
                {s.whyItMatters.text}
              </p>
            </section>
          ) : null}

          {s.keyPoints.length > 0 ? (
            <KeyPoints points={s.keyPoints} evidence={evidence} heading={st("keyPoints")} />
          ) : null}

          {s.synthesis.length > 0 ? (
            <section aria-labelledby="s-synthesis" className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 id="s-synthesis" className="ada-t-h2">
                  {t("synthesis")}
                </h2>
                {s.synthesisLabel ? <AiLabel label={s.synthesisLabel.label} compact /> : null}
              </div>
              <div className="ada-reading flex flex-col gap-4">
                {s.synthesis.map((p) => (
                  <p key={p.slice(0, 48)} className="ada-t-body-lg" {...trContent(locale)}>
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ) : null}

          {s.timeline.length > 0 ? (
            <section aria-labelledby="s-timeline" className="flex flex-col gap-4">
              <h2 id="s-timeline" className="ada-t-h2">
                {st("timeline")}
              </h2>
              <Timeline
                locale={locale}
                updatedAt={formatDateTime(s.updatedAt, locale)}
                items={s.timeline.map((x) => ({
                  at: x.at,
                  text: x.headline,
                  sourceName: x.sourceName,
                  path: x.path,
                }))}
              />
            </section>
          ) : null}

          <section aria-labelledby="s-sources" className="flex flex-col gap-4">
            <h2 id="s-sources" className="ada-t-h2">
              {t("sourcesAndComparison")}
            </h2>
            <CoverageComparison rows={rows} locale={locale} />
            <details className="group rounded-lg ada-card px-4 shadow-e1" open={s.sources.length <= 5}>
              <summary className="ada-t-label flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-text-1 [&::-webkit-details-marker]:hidden">
                <span>{t("sourceLinks", { count: s.sources.length })}</span>
                <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="flex flex-col divide-y divide-border border-t border-border">
                {s.sources.map((x) => (
                  <li
                    key={x.article.shortId}
                    className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <SourceBadge source={x.source} />
                    <span className="flex items-center gap-4">
                      <Link
                        href={x.article.path}
                        className="ada-t-label-sm inline-flex min-h-11 items-center text-brand underline-offset-4 hover:underline"
                      >
                        {t("adaPage")}
                      </Link>
                      <a
                        href={x.outbound.ctaUrl}
                        rel={x.outbound.rel}
                        target="_blank"
                        className="ada-t-label-sm inline-flex min-h-11 min-w-0 items-center gap-1 text-text-1 underline-offset-4 hover:underline"
                      >
                        <span className="truncate">{x.outbound.domain}</span>
                        <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </section>

          {first ? (
            <OutboundCta
              ctaUrl={first.outbound.ctaUrl}
              domain={first.outbound.domain}
              rel={first.outbound.rel}
              sourceName={first.source.name}
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <ShareButton
              url={absoluteUrl(s.path, locale)}
              title={s.headline.text}
              source={first?.source.name ?? ""}
              shortId={s.shortId}
            />
            <LikeButton subject="story" shortId={s.shortId} />
            <SaveButton subject="story" shortId={s.shortId} tone="raised" surface="story" />
            <ReaderLink shortId={s.shortId} slugId={`${s.slug}-${s.shortId}`} />
            <Link
              href="/icerik-kaldirma-ve-telif"
              className="ada-t-label-sm inline-flex min-h-11 items-center px-3 text-text-2 underline-offset-4 hover:underline"
            >
              {t("report")}
            </Link>
          </div>
          <p className="ada-t-caption max-w-[62ch] text-text-3">{t("rights")}</p>
          <PushOptIn variant="card" countView />
          {s.correction ? (
            <p
              role="note"
              className="ada-t-body-sm rounded-md border border-warning bg-warning-soft p-3 text-warning"
            >
              {s.correction.note}
            </p>
          ) : null}
        </div>

        <aside aria-label={t("aside")} className="flex flex-col gap-6">
          {s.firstReporter ? (
            <div className="flex flex-col gap-2 rounded-lg ada-card p-4 shadow-e1">
              <p className="ada-t-overline inline-flex items-center gap-1.5 text-success">
                <BadgeCheck aria-hidden className="size-4" />
                {st("firstReporter", { source: s.firstReporter.shortName })}
              </p>
              <SourceBadge source={s.firstReporter} size="lg" />
              <time dateTime={s.firstPublishedAt} className="ada-t-caption text-text-3 tabular-nums">
                {formatDateTime(s.firstPublishedAt, locale)}
              </time>
            </div>
          ) : null}
          <nav aria-label={t("explore")} className="flex flex-col gap-3">
            <h2 className="ada-t-h3">{t("explore")}</h2>
            <ul className="flex flex-wrap gap-2">
              <li>
                <ChipLink href={`/${s.category}`}>{categoryLabel(s.category, locale)}</ChipLink>
              </li>
              {s.topics.map((tp) => (
                <li key={tp.slug}>
                  <ChipLink href={tp.path}>{tp.name}</ChipLink>
                </li>
              ))}
              {s.districts.map((d) => (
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

      {s.related.length > 0 ? (
        <section aria-labelledby="s-related" className="flex flex-col gap-4 pt-4">
          <h2 id="s-related" className="ada-t-h2">
            {t("related")}
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {s.related.slice(0, 6).map((r) => (
              <li key={r.shortId} className="flex">
                <StoryCard story={r} locale={locale} className="w-full" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
