import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/** Publisher call-to-action: "Siteye git" button (UTM url) + "Devamını oku: {domain}" link. Plain rel from the API. */
export async function OutboundCta({
  ctaUrl,
  domain,
  rel,
  sourceName,
  className,
}: {
  ctaUrl: string;
  domain: string;
  rel: string;
  sourceName: string;
  className?: string;
}) {
  const t = await getTranslations("Pages.article");
  const a = await getTranslations("action");
  return (
    <aside
      aria-label={t("ctaLabel")}
      className={cn("ada-glass ada-glass-thick flex flex-col gap-3 rounded-xl p-5", className)}
      style={{ "--glass-accent": "var(--ada-brand)", "--glass-accent-mix": "22%" } as React.CSSProperties}
    >
      <p className="font-display text-lg leading-snug font-semibold text-text-1">
        {t("ctaTitle", { source: sourceName })}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <a
          href={ctaUrl}
          rel={rel}
          target="_blank"
          data-magnetic=""
          className={buttonClasses({ variant: "primary", size: "lg" })}
        >
          <ExternalLink aria-hidden className="size-4" />
          {a("goToSite")}
        </a>
        <a
          href={ctaUrl}
          rel={rel}
          target="_blank"
          className="ada-t-label inline-flex min-h-11 items-center gap-1.5 text-brand-soft-text underline underline-offset-4 hover:no-underline"
        >
          {a("readMoreAt", { domain })}
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
      </div>
    </aside>
  );
}
