import type { CatalogPackage } from "@ada/shared";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { fmt, getCopy } from "./copy";
import { PackageIcon } from "./PackageIcon";

/** Package card (server-renderable, crawlable link to the package page). The follow action lives on the page and in the store grid. */
export function PackageCard({
  pkg,
  locale,
  action,
  className,
}: {
  pkg: CatalogPackage;
  locale: string;
  action?: React.ReactNode;
  className?: string;
}) {
  const c = getCopy(locale);
  const meta = [
    pkg.counts.sources ? fmt(c.sourcesN, { n: pkg.counts.sources }) : "",
    pkg.counts.topics ? fmt(c.topicsN, { n: pkg.counts.topics }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article
      className={cn(
        "relative flex h-full flex-col gap-3 rounded-lg ada-card p-4 shadow-e1 transition-colors hover:bg-bg-sunken",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <PackageIcon icon={pkg.icon} />
        <div className="min-w-0 flex-1">
          <h3 className="ada-t-h3 text-balance">
            <Link href={pkg.path} className="after:absolute after:inset-0 after:content-['']">
              {pkg.name}
            </Link>
          </h3>
          <p className="ada-t-body-sm text-text-3">{meta}</p>
        </div>
      </div>
      <p className="ada-t-body-sm line-clamp-3 text-text-2">{pkg.description}</p>
      <div className="mt-auto flex items-center justify-between gap-3 pt-1">
        <ul className="flex -space-x-1.5 rtl:space-x-reverse" aria-label={c.packageSources}>
          {pkg.sourcePreview.slice(0, 4).map((s) => (
            <li key={s.id} className="rounded-sm bg-surface">
              <SourceBadge source={s} showName={false} />
            </li>
          ))}
        </ul>
        {action ? <div className="relative z-10">{action}</div> : null}
      </div>
    </article>
  );
}
