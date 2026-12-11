"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { IconButton } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { formatRelative } from "@/lib/format";
import { useProfile } from "./ProfileProvider";

export function SavedList() {
  const p = useProfile();
  const t = useTranslations("Rest.me");
  const locale = useLocale();
  if (!p.ready) return <Skeleton className="h-24 w-full" />;
  if (p.bookmarks.length === 0) return <EmptyState title={t("savedEmpty")} text={t("savedEmptyText")} />;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg ada-card">
      {p.bookmarks.map((b) => (
        <li key={`${b.subject}-${b.shortId}`} className="flex items-start gap-3 p-4">
          <Link href={b.path} className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="ada-t-label">{b.headline}</span>
            {b.excerpt ? <span className="ada-t-body-sm line-clamp-2 text-text-2">{b.excerpt}</span> : null}
            <span className="ada-t-caption text-text-3">
              {b.sourceName} · {t("savedAt", { time: formatRelative(b.savedAt, locale) })}
            </span>
          </Link>
          <IconButton
            label={t("remove")}
            onClick={() => void p.toggleSave(b.subject, b.shortId, "bookmarks")}
          >
            <Trash2 aria-hidden className="size-5" />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}
