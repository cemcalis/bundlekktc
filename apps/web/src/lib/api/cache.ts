/** Revalidation windows in seconds (ARCHITECTURE §10) and fetch-tag builders. */
export const REVALIDATE = {
  config: 300,
  home: 60,
  hub: 60,
  story: 300,
  article: 300,
  articleOld: 3600,
  rehber: 600,
  archivePast: 86_400,
  search: 30,
} as const;

export const tags = {
  config: () => "config",
  home: () => "home",
  story: (shortId: string) => `story:${shortId}`,
  article: (shortId: string) => `article:${shortId}`,
  hub: (kind: string, slug: string) => `hub:${kind}:${slug}`,
  services: (kind: string) => `services:${kind}`,
};

/** Articles older than 7 days change rarely: revalidate hourly instead of every 5 minutes. */
export function articleRevalidate(publishedAtIso: string, now = Date.now()): number {
  return now - Date.parse(publishedAtIso) > 7 * 86_400_000 ? REVALIDATE.articleOld : REVALIDATE.article;
}
