import type { Headline, KeyPoint, SourceRef, StoryDetail } from "@ada/shared";

/** Only OUR content is rendered in reader mode: summary, key points, synthesis and outbound source links. */
export interface ReaderData {
  shortId: string;
  slug: string;
  headline: Headline;
  updatedAt: string;
  summary: { text: string; label: string; ai: boolean } | null;
  keyPoints: KeyPoint[];
  synthesis: string[];
  synthesisLabel: string | null;
  sources: { source: SourceRef; headline: string; domain: string; ctaUrl: string; rel: string }[];
  electionNotice: string | null;
  correction: { at: string; note: string } | null;
  words: number;
}

export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 200));

/** The summary a card/sheet shows: the AI text when it passed the gates, else the extractive teaser. */
export function pickSummary(s: Pick<StoryDetail, "summary" | "teaser">) {
  const ok = s.summary.state === "ok" && !!s.summary.text;
  const text = ok ? (s.summary.text as string) : s.teaser;
  return text ? { text, ai: ok, label: s.summary.label } : null;
}

export function toReaderData(s: StoryDetail): ReaderData {
  const sum = pickSummary(s);
  return {
    shortId: s.shortId,
    slug: s.slug,
    headline: s.headline,
    updatedAt: s.updatedAt,
    summary: sum,
    keyPoints: s.keyPoints,
    synthesis: s.synthesis,
    synthesisLabel: s.synthesisLabel?.label ?? null,
    sources: s.sources.map((x) => ({
      source: x.source,
      headline: x.article.headline.original,
      domain: x.outbound.domain,
      ctaUrl: x.outbound.ctaUrl,
      rel: x.outbound.rel,
    })),
    electionNotice: s.electionNotice,
    correction: s.correction,
    words:
      wordCount(sum?.text ?? "") +
      s.synthesis.reduce((n, p) => n + wordCount(p), 0) +
      s.keyPoints.reduce((n, p) => n + wordCount(p.text), 0),
  };
}
