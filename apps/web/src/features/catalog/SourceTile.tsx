"use client";

import type { CatalogSource } from "@ada/shared";
import { Check, Plus } from "lucide-react";
import { useLocale } from "next-intl";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { intlTagOf } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useProfile } from "../profile/ProfileProvider";
import { fmt } from "./copy";
import { useCopy } from "./useCopy";

/** Publisher tile: logo + name + follower count; the round badge toggles follow (+ becomes a check). */
type TileSource = Pick<CatalogSource, "id" | "name" | "shortName" | "logoUrl"> &
  Partial<Pick<CatalogSource, "followerCount" | "suggested">>;

export function SourceTile({ source, className }: { source: TileSource; className?: string }) {
  const followers = source.followerCount ?? 0;
  const c = useCopy();
  const intl = intlTagOf(useLocale());
  const p = useProfile();
  const on = p.ready && p.isFollowing("source", source.id);
  return (
    <div
      className={cn(
        "relative flex items-center gap-3 rounded-lg ada-card p-3 shadow-e1 transition-colors hover:bg-bg-sunken",
        className,
      )}
    >
      <Link href={`/kaynak/${source.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md">
        <SourceBadge source={source} size="lg" showName={false} className="shrink-0" />
        <span className="flex min-w-0 flex-col">
          <span className="ada-t-label truncate">{source.name}</span>
          <span className="ada-t-body-sm truncate text-text-3">
            {source.suggested ? `${c.suggested} · ` : ""}
            {followers > 0 ? fmt(c.followers, { n: followers.toLocaleString(intl) }) : c.noFollowers}
          </span>
        </span>
      </Link>
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${on ? c.following : c.follow}: ${source.name}`}
        onClick={() => void p.toggleFollow("source", source.id)}
        className={cn(
          "ada-press relative inline-flex size-9 shrink-0 items-center justify-center rounded-pill border transition-colors",
          "after:absolute after:-inset-1 after:content-['']",
          on
            ? "border-brand bg-brand text-brand-contrast"
            : "border-border-strong bg-surface text-text-1 hover:bg-bg-sunken",
        )}
      >
        {on ? (
          <Check aria-hidden className="size-4" strokeWidth={2.5} />
        ) : (
          <Plus aria-hidden className="size-4" strokeWidth={2.5} />
        )}
      </button>
    </div>
  );
}
