import type { StoryDetail } from "@ada/shared";
import type { ReaderData } from "./ReaderView";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Only OUR content crosses to the client: summary, key points, synthesis and outbound source links. */
export function toReaderData(s: StoryDetail): ReaderData {
  const summaryText = s.summary.state === "ok" && s.summary.text ? s.summary.text : s.teaser;
  const synthesis = s.synthesis;
  return {
    shortId: s.shortId,
    path: s.path,
    headline: s.headline,
    updatedAt: s.updatedAt,
    summary: summaryText ? { text: summaryText, label: s.summary.label, ai: s.summary.state === "ok" } : null,
    keyPoints: s.keyPoints,
    synthesis,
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
      words(summaryText) +
      synthesis.reduce((n, p) => n + words(p), 0) +
      s.keyPoints.reduce((n, p) => n + words(p.text), 0),
  };
}
