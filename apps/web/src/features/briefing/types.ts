import type { Chapter, Sentence } from "./machine";

/** Mirror of GET /v1/briefing/today (apps/api/src/modules/briefing/schema.ts). */
export interface BriefingItem {
  rank: number;
  shortId: string;
  headline: string;
  summary: string;
  summaryKind: "ai" | "excerpt";
  sources: { name: string }[];
  sourceCount: number;
  publishedAt: string;
  category: string;
  path: string;
  appLink: string;
}
export interface Briefing {
  id: string;
  date: string;
  edition: "morning" | "evening";
  title: string;
  locale: string;
  district: string | null;
  topic: string | null;
  generatedAt: string;
  aiLabel: string;
  estimatedSeconds: number;
  items: BriefingItem[];
  script: { lang: string; text: string; sentences: Sentence[]; chapters: Chapter[]; totalMs: number };
  path: string;
  appLink: string;
}
