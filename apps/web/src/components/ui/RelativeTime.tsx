"use client";

import { useEffect, useState } from "react";
import { formatDateTime, formatRelative } from "@/lib/format";

/**
 * Hydration-safe relative time. The server renders a value for its own `now`; the client keeps that
 * markup during hydration (`suppressHydrationWarning`) and then refreshes every 30 s.
 * `<time datetime>` + title carry the exact instant for crawlers and hover.
 */
export function RelativeTime({
  iso,
  locale,
  className,
  now: nowProp,
}: {
  iso: string;
  locale: string;
  className?: string;
  /** Fixed clock for styleguide/tests. */
  now?: number;
}) {
  const [now, setNow] = useState<number | undefined>(nowProp);
  useEffect(() => {
    if (nowProp !== undefined) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [nowProp]);
  return (
    <time dateTime={iso} title={formatDateTime(iso, locale)} className={className} suppressHydrationWarning>
      {formatRelative(iso, locale, now ?? nowProp ?? Date.now())}
    </time>
  );
}
