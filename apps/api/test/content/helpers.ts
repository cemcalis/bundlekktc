import { type SourceConfig, SourceConfigSchema } from "@ada/shared";

/** Minimal valid SourceConfig with owner defaults (snippet+ai+link); override license/content fields. */
export function makeSource(
  over: {
    id?: string;
    license?: Record<string, unknown>;
    content?: Record<string, unknown>;
    images?: Record<string, unknown>;
  } = {},
): SourceConfig {
  return SourceConfigSchema.parse({
    id: over.id ?? "t-src",
    name: "Test Gazete",
    shortName: "Test Gazete",
    region: "kktc",
    country: "KKTC",
    lang: "tr",
    kind: "newspaper",
    homepage: "https://t-src.example/",
    enabled: true,
    weight: 1,
    defaultCategory: "gundem",
    feeds: [],
    images: {
      inFeed: true,
      strategy: "enclosure",
      proxy: true,
      ogImage: false,
      social: false,
      ...over.images,
    },
    license: {
      reuse: "snippet+ai+link",
      aiProcessing: "excerpt",
      socialImages: false,
      robotsAllowsFeeds: true,
      robotsCheckedAt: "2026-11-25",
      tosReviewed: true,
      tosReviewedAt: "2026-11-25",
      contentSignal: { aiTrain: null, search: null, aiInput: null },
      tdmReservation: false,
      noSnippet: false,
      maxSnippet: null,
      crawlDelaySec: null,
      botChallenged: false,
      fullTextLicenseRef: null,
      notes: "test",
      ...over.license,
    },
    ...(over.content ? { content: over.content } : {}),
  });
}
