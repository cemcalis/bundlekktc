"use client";

import { CATEGORIES, type Follow, MAIN_DISTRICTS } from "@ada/shared";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/categories";
import { useFlip } from "@/lib/motion/useFlip";
import { useProfile } from "./ProfileProvider";

const HREF: Record<Follow["kind"], (r: string) => string> = {
  source: (r) => `/kaynak/${r}`,
  topic: (r) => `/konu/${r}`,
  district: (r) => `/ilce/${r}`,
  category: (r) => `/${r}`,
  author: (r) => `/yazar/${r}`,
};

export function FollowingList() {
  const p = useProfile();
  const t = useTranslations("Rest.me");
  const locale = useLocale();
  const flip = useFlip<HTMLDivElement>(p.profile?.follows?.map((f) => `${f.kind}-${f.ref}`).join("|"));
  if (!p.ready) return <Skeleton className="h-24 w-full" />;
  const follows = p.profile?.follows ?? [];
  const label = (f: { kind: Follow["kind"]; ref: string }) =>
    f.kind === "category"
      ? categoryLabel(f.ref, locale)
      : f.kind === "district"
        ? (MAIN_DISTRICTS.find((d) => d.id === f.ref)?.[locale === "tr" ? "tr" : "en"] ?? f.ref)
        : f.ref.replaceAll("-", " ");
  const kinds: Follow["kind"][] = ["source", "topic", "district", "category", "author"];
  const suggestions = [
    ...MAIN_DISTRICTS.map((d) => ({ kind: "district" as const, ref: d.id })),
    ...CATEGORIES.slice(0, 6).map((c) => ({ kind: "category" as const, ref: c.slug })),
  ].filter((s) => !p.isFollowing(s.kind, s.ref));
  return (
    <div ref={flip} className="flex flex-col gap-8">
      {follows.length === 0 ? (
        <EmptyState title={t("followEmpty")} text={t("followEmptyText")} />
      ) : (
        kinds
          .filter((k) => follows.some((f) => f.kind === k))
          .map((k) => (
            <section key={k} aria-labelledby={`k-${k}`} className="flex flex-col gap-3">
              <h2 id={`k-${k}`} className="ada-t-h3">
                {t(`kind.${k}`)}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {follows
                  .filter((f) => f.kind === k)
                  .map((f) => (
                    <li
                      key={f.ref}
                      data-flip={`${f.kind}-${f.ref}`}
                      className="flex items-center gap-1 rounded-pill ada-card ps-4"
                    >
                      <Link href={HREF[k](f.ref)} className="ada-t-label capitalize">
                        {label(f)}
                      </Link>
                      <button
                        type="button"
                        onClick={() => void p.toggleFollow(f.kind, f.ref)}
                        className="ada-t-label-sm inline-flex min-h-11 items-center rounded-pill px-3 text-text-2 hover:bg-bg-sunken"
                      >
                        {t("unfollow")}
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          ))
      )}
      <section aria-labelledby="sugg" className="flex flex-col gap-3">
        <h2 id="sugg" className="ada-t-h3">
          {t("followSuggest")}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <li key={`${s.kind}-${s.ref}`} data-flip={`${s.kind}-${s.ref}`}>
              <Chip variant="follow" onClick={() => void p.toggleFollow(s.kind, s.ref)}>
                + {label(s)}
              </Chip>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
