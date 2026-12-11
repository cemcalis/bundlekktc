// biome-ignore-all lint/suspicious/noArrayIndexKey: static, never-reordered lists (skeletons, decorative art, key points)
import type { KeyPoint, SourceRef } from "@ada/shared";
import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { trContent } from "./ContentLang";

export interface EvidenceSource {
  source: SourceRef;
  /** Source article title / excerpt shown in the disclosure. */
  title?: string;
  excerpt?: string;
  path?: string;
}

/**
 * Key points with an evidence disclosure per point ("Kanıt: {source}", improvement #3).
 * Native <details>: accessible, keyboard friendly, zero JS. `evidence` maps article shortId -> source.
 */
export function KeyPoints({
  points,
  evidence = {},
  heading,
  className,
}: {
  points: KeyPoint[];
  evidence?: Record<string, EvidenceSource>;
  heading?: string;
  className?: string;
}) {
  const t = useTranslations("Ui.evidence");
  const s = useTranslations("story");
  const locale = useLocale();
  if (points.length === 0) return null;
  return (
    <section className={className} aria-label={heading ?? s("keyPoints")}>
      <h2 className="ada-t-h3 mb-3">{heading ?? s("keyPoints")}</h2>
      <ol className="flex flex-col gap-3">
        {points.map((p, i) => {
          const found = p.evidence.map((id) => evidence[id]).filter((e): e is EvidenceSource => !!e);
          const label =
            found.length === 0
              ? t("none")
              : found.length === 1
                ? t("show", { source: found[0]?.source.shortName ?? "" })
                : t("multiple", { count: found.length });
          return (
            <li key={`${i}-${p.text.slice(0, 12)}`} className="flex gap-3">
              <span aria-hidden className="mt-[0.6em] size-2 shrink-0 rounded-pill bg-accent" />
              <div className="min-w-0 flex-1">
                <p className="ada-t-body-lg" {...trContent(locale)}>
                  {p.text}
                </p>
                {found.length > 0 ? (
                  <details className="group mt-1">
                    <summary className="ada-t-label-sm inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-pill text-brand marker:hidden hover:underline [&::-webkit-details-marker]:hidden">
                      {label}
                      <ChevronDown
                        aria-hidden
                        className="size-3.5 transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <ul className="mt-2 flex flex-col gap-2 rounded-md border border-border bg-bg-sunken p-3">
                      {found.map((e) => (
                        <li key={e.source.id} className="ada-t-body-sm">
                          <span className="font-bold">{e.source.shortName}</span>
                          {e.title ? <span className="text-text-2">{`: ${e.title}`}</span> : null}
                          {e.excerpt ? <p className={cn("mt-0.5 text-text-3")}>{e.excerpt}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
