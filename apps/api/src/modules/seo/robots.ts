import type { RobotsData } from "@ada/shared";
import type { Config } from "../../config";

/** AI answer/search crawlers: allowed (Ada wants to be found and cited by assistants). */
export const AI_SEARCH_BOTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Perplexity-User",
  "Claude-SearchBot",
  "Claude-User",
  "Applebot",
] as const;
/**
 * AI training-only crawlers: blocked. Ada shows short AI summaries of publishers' reporting with links
 * back; we do not hand that corpus to model trainers (publisher goodwill, BRIEF 15). Google-Extended and
 * Applebot-Extended are opt-out tokens only and do not affect Search ranking.
 */
export const AI_TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "Meta-ExternalAgent",
  "cohere-ai",
  "PetalBot",
] as const;

/**
 * robots.txt data. Public pages are open to every crawler including AI search bots (explicit groups:
 * a crawler that matches a named group ignores the `*` group, so each repeats the same disallows);
 * AI training crawlers are blocked; utility, search and tracking URLs are disallowed.
 */
export function robotsData(config: Pick<Config, "ADA_PUBLIC_URL" | "ADA_INDEXNOW_KEY">): RobotsData {
  const base = config.ADA_PUBLIC_URL.replace(/\/$/, "");
  const disallow = [
    "/admin",
    "/api/",
    "/v1/",
    "/ara",
    "/search",
    "/l/",
    "/*?*utm_",
    "/*?*fbclid=",
    "/*?*gclid=",
    "/en/ara",
  ];
  const allow = ["/", "/api/v1/img/"];
  const rules = [
    { userAgent: "*", allow, disallow },
    ...AI_SEARCH_BOTS.map((userAgent) => ({ userAgent, allow, disallow })),
    ...AI_TRAINING_BOTS.map((userAgent) => ({ userAgent, allow: [] as string[], disallow: ["/"] })),
  ];
  const sitemaps = [`${base}/sitemaps/index.xml`, `${base}/sitemaps/news.xml`];
  const lines: string[] = [];
  for (const r of rules) {
    lines.push(`User-agent: ${r.userAgent}`);
    for (const a of r.allow) lines.push(`Allow: ${a}`);
    for (const d of r.disallow) lines.push(`Disallow: ${d}`);
    lines.push("");
  }
  for (const s of sitemaps) lines.push(`Sitemap: ${s}`);
  return { text: `${lines.join("\n")}\n`, sitemaps, rules };
}
