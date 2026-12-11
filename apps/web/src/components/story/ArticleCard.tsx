import type { ArticleCard as ArticleCardData } from "@ada/shared";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { Headline } from "./Headline";
import { Kicker } from "./Kicker";

/**
 * One ingested article (source hubs, archive, search, Story pages). Opens ITS OWN Ada page
 * (`article.path`), never the publisher. `standard` = media on top, `compact` = text + 88 px thumb.
 */
export function ArticleCard({
  article,
  locale,
  variant = "standard",
  actions,
  now,
  className,
}: {
  article: ArticleCardData;
  locale: string;
  variant?: "standard" | "compact";
  actions?: ReactNode;
  now?: number;
  className?: string;
}) {
  const t = useTranslations("Ui.card");
  const label = t("aria", {
    title: article.headline.text,
    source: article.source.shortName,
    time: formatRelative(article.publishedAt, locale, now),
    sources: "",
  }).replace(/\s*\.?\s*$/, "");
  const link = (
    <Link
      href={article.path}
      aria-label={label}
      suppressHydrationWarning
      className="rounded-sm outline-offset-4 after:absolute after:inset-0 after:z-0 after:rounded-[inherit] after:content-['']"
    >
      <Headline
        headline={article.headline}
        as="h3"
        className={cn(variant === "compact" ? "ada-t-card-compact" : "ada-t-card-title", "text-text-1")}
      />
    </Link>
  );
  const meta = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-text-2">
      <SourceBadge source={article.source} />
      <span aria-hidden>·</span>
      <RelativeTime
        iso={article.publishedAt}
        locale={locale}
        now={now}
        className="ada-t-caption tabular-nums"
      />
    </div>
  );

  if (variant === "compact") {
    return (
      <article className={cn("ada-press relative flex items-start gap-3 py-3", className)}>
        <div className="min-w-0 flex-1">
          <Kicker category={article.category} locale={locale} className="mb-1" />
          {link}
          <div className="mt-1.5">{meta}</div>
        </div>
        <ImageWithFallback
          image={article.image}
          category={article.category}
          ratio="1 / 1"
          sizes="88px"
          className="size-[88px] shrink-0 rounded-md"
        />
        {actions ? <div className="relative z-10 -me-2 shrink-0">{actions}</div> : null}
      </article>
    );
  }
  return (
    <article
      className={cn(
        "ada-lift ada-press relative flex flex-col overflow-hidden rounded-lg ada-card",
        className,
      )}
    >
      <ImageWithFallback image={article.image} category={article.category} ratio="16 / 10" rounded={false} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <Kicker category={article.category} locale={locale} />
        {link}
        {article.excerpt ? <p className="ada-t-body-sm line-clamp-2 text-text-2">{article.excerpt}</p> : null}
        <div className="mt-auto pt-1">{meta}</div>
      </div>
      {actions ? <div className="absolute end-1 top-1 z-10">{actions}</div> : null}
    </article>
  );
}
