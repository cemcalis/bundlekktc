// biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: aria props are valid on the roles/landmarks used; Biome role inference is conservative
import type { StoryCard as StoryCardData } from "@ada/shared";
import { Layers, Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { type CSSProperties, type ReactNode, ViewTransition } from "react";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { IntentLink } from "@/components/ui/IntentLink";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { HeadlineMark } from "@/features/clickbait/HeadlineMark";
import { CardSummary } from "@/features/reader/CardSummary";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { trContent } from "./ContentLang";
import { Headline } from "./Headline";
import { Kicker } from "./Kicker";

export type StoryCardVariant = "hero" | "standard" | "compact" | "list-row" | "breaking" | "sponsored";

interface Props {
  story: StoryCardData;
  variant?: StoryCardVariant;
  locale: string;
  /** LCP image: eager + high priority (first hero only). */
  priority?: boolean;
  /** list-row rank (1-based). */
  rank?: number;
  /** Sponsored variant: advertiser label. */
  advertiser?: string;
  /** Slot for a client BookmarkButton etc. (kept outside the link, above it). */
  actions?: ReactNode;
  /** Fixed clock for styleguide screenshots/tests. */
  now?: number;
  /** Honest label chip (En çok okunan / Senin için / Öne çıkan), chosen by the page from real data. */
  badge?: ReactNode;
  className?: string;
}

/** The card's single link: stretched over the whole card, accessible name per DESIGN §9. */
function CardLink({
  story,
  locale,
  now,
  className,
  children,
}: Pick<Props, "story" | "locale" | "now"> & { className?: string; children: ReactNode }) {
  const t = useTranslations("Ui.card");
  const s = useTranslations("story");
  const label = t("aria", {
    title: story.headline.text,
    source: story.sources[0]?.shortName ?? "",
    time: formatRelative(story.updatedAt, locale, now),
    sources: s("sourceCount", { count: story.sourceCount }),
  });
  return (
    <IntentLink
      href={story.path}
      aria-label={label}
      suppressHydrationWarning
      className={cn(
        "outline-offset-4 after:absolute after:inset-0 after:z-0 after:rounded-[inherit] after:content-['']",
        className,
      )}
    >
      {children}
    </IntentLink>
  );
}

/** Adaptive glass tint: photo's dominant colour, else the category colour (see .ada-glass `--glass-accent`). */
function tintStyle(story: StoryCardData): CSSProperties {
  return {
    "--glass-accent": story.image?.dominantColor ?? `var(--ada-cat-${story.category})`,
  } as CSSProperties;
}

/** Shared-element wrapper: the card image morphs into the Story hero (same name on StoryPage). */
function MorphImage({ story, children }: { story: StoryCardData; children: ReactNode }) {
  return (
    <ViewTransition name={`story-${story.shortId}`} share="ada-morph" default="none">
      {children}
    </ViewTransition>
  );
}

function Meta({
  story,
  locale,
  now,
  onImage = false,
  showSource = true,
  hideSourceCount = false,
  wrap = false,
}: Pick<Props, "story" | "locale" | "now"> & {
  onImage?: boolean;
  showSource?: boolean;
  hideSourceCount?: boolean;
  /** Narrow columns (list rows): the summary pill drops to its own line instead of squeezing the source. */
  wrap?: boolean;
}) {
  const s = useTranslations("story");
  const tone = onImage ? "text-white/85" : "text-text-2";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className={cn("flex min-w-0 items-center gap-2", wrap && "flex-wrap")}>
        <div
          className={cn(
            "flex min-w-0 items-center gap-x-2 whitespace-nowrap",
            wrap ? "max-w-full" : "flex-1",
            tone,
          )}
        >
          {showSource && story.sources[0] ? (
            <SourceBadge source={story.sources[0]} className={onImage ? "text-white" : "text-text-1"} />
          ) : null}
          <span aria-hidden className="shrink-0">
            ·
          </span>
          <RelativeTime
            iso={story.updatedAt}
            locale={locale}
            now={now}
            className="ada-t-caption shrink-0 tabular-nums"
          />
          {story.sourceCount > 1 && !hideSourceCount ? (
            <span className="ada-t-caption inline-flex shrink-0 items-center gap-1">
              <Layers aria-hidden className="size-3.5" />
              {s("sourceCount", { count: story.sourceCount })}
            </span>
          ) : null}
        </div>
        <span className="shrink-0">
          <CardSummary story={story} onImage={onImage} />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        <HeadlineMark headline={story.headline} onImage={onImage} />
      </div>
    </div>
  );
}

export function StoryCard({
  story,
  variant = "standard",
  locale,
  priority = false,
  rank,
  advertiser,
  actions,
  now,
  badge,
  className,
}: Props) {
  const t = useTranslations("Ui.card");
  const alt = story.headline.text;

  if (variant === "hero") {
    return (
      <article
        data-sheen=""
        className={cn(
          "ada-lift ada-press ada-sheen relative isolate flex min-h-[300px] flex-col justify-end overflow-hidden rounded-xl border border-border text-white md:min-h-[340px]",
          className,
        )}
      >
        <MorphImage story={story}>
          <div className="absolute inset-0 overflow-hidden">
            <div className="ada-parallax absolute inset-0">
              <ImageWithFallback
                fill
                image={story.image}
                category={story.category}
                priority={priority}
                lowPriority={!priority}
                alt={alt}
                sizes="(min-width: 1280px) 520px, (min-width: 1024px) 44vw, (min-width: 640px) 58vw, 86vw"
              />
            </div>
          </div>
        </MorphImage>
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-image-scrim via-image-scrim/70 to-transparent to-75%"
        />
        <div className="relative z-[1] p-4 pt-20 md:p-5 md:pt-24">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              {story.flags.breaking ? <BreakingChip /> : null}
              <Kicker category={story.category} locale={locale} onImage />
            </div>
            <CardLink story={story} locale={locale} now={now} className="rounded-sm">
              <Headline
                headline={story.headline}
                as="h3"
                className="ada-t-card-hero text-white"
                toggle="none"
              />
            </CardLink>
            <Meta story={story} locale={locale} now={now} onImage />
          </div>
        </div>
        {actions ? <div className="absolute end-2 top-2 z-10">{actions}</div> : null}
      </article>
    );
  }

  if (variant === "compact" || variant === "list-row") {
    const rankEl =
      variant === "list-row" ? (
        <span
          aria-label={t("rank", { n: rank ?? 0 })}
          className="w-8 shrink-0 pt-0.5 font-display text-[28px] leading-8 font-semibold text-text-3 tabular-nums"
        >
          {rank}
        </span>
      ) : null;
    return (
      <article className={cn("ada-press relative flex items-start gap-3 py-3", className)}>
        {rankEl}
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Kicker category={story.category} locale={locale} />
            {badge}
          </div>
          <CardLink story={story} locale={locale} now={now} className="rounded-sm">
            <Headline
              headline={story.headline}
              as="h3"
              className="ada-t-card-compact text-text-1"
              toggle="none"
            />
          </CardLink>
          <div className="mt-1.5">
            <Meta story={story} locale={locale} now={now} wrap />
          </div>
        </div>
        <ImageWithFallback
          image={story.image}
          category={story.category}
          alt={alt}
          ratio="1 / 1"
          sizes="88px"
          className={cn("shrink-0 rounded-md", variant === "list-row" ? "size-[72px]" : "size-[88px]")}
        />
        {actions ? <div className="relative z-10 -me-2 shrink-0">{actions}</div> : null}
      </article>
    );
  }

  if (variant === "breaking") {
    return (
      <article
        className={cn(
          "ada-lift ada-press relative flex gap-4 rounded-lg border border-border border-s-4 border-s-breaking bg-surface p-4 shadow-e1",
          className,
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <BreakingChip className="self-start" />
          <CardLink story={story} locale={locale} now={now} className="rounded-sm">
            <Headline
              headline={story.headline}
              as="h3"
              className="ada-t-card-title text-text-1"
              toggle="none"
            />
          </CardLink>
          <p className="ada-t-body-sm line-clamp-2 text-text-2" {...trContent(locale)}>
            {story.teaser}
          </p>
          <Meta story={story} locale={locale} now={now} />
        </div>
        {story.image ? (
          <ImageWithFallback
            image={story.image}
            category={story.category}
            alt={alt}
            ratio="1 / 1"
            sizes="96px"
            className="hidden size-24 shrink-0 rounded-md sm:block"
          />
        ) : null}
        {actions ? <div className="absolute end-1 top-1 z-10">{actions}</div> : null}
      </article>
    );
  }

  const sponsored = variant === "sponsored";
  return (
    <article
      data-sheen=""
      data-card="standard"
      className={cn(
        "ada-lift ada-press ada-sheen relative flex flex-col overflow-hidden rounded-xl",
        sponsored ? "border border-dashed border-border-strong bg-bg-sunken" : "ada-card",
        className,
      )}
    >
      <div className="relative" data-card-media="">
        <MorphImage story={story}>
          <ImageWithFallback
            image={story.image}
            category={story.category}
            priority={priority}
            alt={alt}
            ratio="16 / 10"
            rounded={false}
          />
        </MorphImage>
        {sponsored ? null : (
          <>
            <div
              data-card-chips=""
              className="pointer-events-none absolute inset-x-3 top-3 z-[1] flex items-center gap-2"
            >
              {story.flags.breaking ? <BreakingChip /> : null}
              <span
                style={tintStyle(story)}
                className="ada-glass ada-glass-image ada-glass-flat inline-flex items-center rounded-pill px-2.5 py-1"
              >
                <Kicker category={story.category} locale={locale} onImage />
              </span>
              {badge}
            </div>
            {story.sourceCount > 1 ? <SourceCountChip story={story} /> : null}
          </>
        )}
      </div>
      <div data-card-body="" className="flex flex-1 flex-col gap-2 p-4">
        {sponsored ? (
          <span className="ada-t-overline inline-flex items-center gap-1.5 text-text-2">
            <Megaphone aria-hidden className="size-3.5" />
            {t("sponsoredBy", { advertiser: advertiser ?? "" })}
          </span>
        ) : null}
        <CardLink story={story} locale={locale} now={now} className="rounded-sm">
          <Headline
            headline={story.headline}
            as="h3"
            className="ada-t-card-title text-text-1"
            toggle="none"
          />
        </CardLink>
        {!sponsored ? (
          <p data-card-teaser="" className="ada-t-body-sm line-clamp-2 text-text-2" {...trContent(locale)}>
            {story.teaser}
          </p>
        ) : null}
        <div className="mt-auto pt-1">
          <Meta story={story} locale={locale} now={now} hideSourceCount />
        </div>
      </div>
      {actions ? <div className="absolute end-1 top-1 z-10">{actions}</div> : null}
    </article>
  );
}

/** "3 kaynak" as a glass chip on the photo's bottom-start corner. */
function SourceCountChip({ story }: { story: StoryCardData }) {
  const s = useTranslations("story");
  return (
    <span
      style={tintStyle(story)}
      className="ada-glass ada-glass-image ada-glass-flat pointer-events-none absolute start-3 bottom-3 z-[1] ada-t-label-sm inline-flex items-center gap-1 rounded-pill px-2.5 py-1"
    >
      <Layers aria-hidden className="size-3" />
      {s("sourceCount", { count: story.sourceCount })}
    </span>
  );
}

/** SON DAKİKA chip with ping dot (paused under reduced motion). */
export function BreakingChip({ className }: { className?: string }) {
  const t = useTranslations("Ui.card");
  return (
    <span
      className={cn(
        "ada-caps ada-t-overline inline-flex items-center gap-1.5 rounded-pill bg-breaking px-2.5 py-1 text-on-breaking",
        className,
      )}
    >
      <span className="relative flex size-2">
        <span className="ada-ping absolute inline-flex size-full rounded-pill bg-on-breaking" />
        <span className="relative inline-flex size-2 rounded-pill bg-on-breaking" />
      </span>
      {t("breaking")}
    </span>
  );
}
