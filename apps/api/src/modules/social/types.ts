import type { CardFormat, CardVariant, SourceConfig } from "@ada/shared";
import type { ModuleDeps } from "../images/deps";

export type { CardFormat, CardVariant };

/** Dependency bag of the social module (ARCHITECTURE section 6) plus injectable seams for tests. */
export interface SocialDeps extends ModuleDeps {
  /** Photo bytes for a policy-cleared article_images id. Default: the images service (SSRF-safe fetch). */
  loadPhoto?: (imageId: string) => Promise<Buffer | null>;
  /** Cache directory for rendered PNGs (default: ADA_SOCIAL_CACHE_DIR or data/social-cache). */
  cacheDir?: string;
  /** Platform HTTP (tests mock this). */
  fetch?: typeof fetch;
}

export type RehberKind = "gunluk" | "hava" | "doviz" | "eczane";

/** What a card is about. */
export type SocialSubject =
  | { kind: "story"; ref: string }
  | { kind: "article"; ref: string }
  | { kind: "category"; slug: string }
  | { kind: "rehber"; rehber: RehberKind }
  | { kind: "digest"; edition: "morning" | "evening"; date?: string; slide: "cover" | number | "cta" };

export interface RenderOptions {
  /** auto: breaking style when the story is breaking; category: typographic category-colored card. */
  style?: "auto" | "standard" | "breaking" | "category";
}

/** Everything a template needs; photo is a data URI only when policy allowed a publisher image. */
export interface CardData {
  id: string;
  cat: string;
  headline: string;
  summary: string;
  source: string;
  time: string;
  sourceCount: number;
  /** Visible short link text, e.g. "adahaber.example/l/abc123". */
  link: string;
  photo?: string | null;
  fx?: number;
  fy?: number;
  ai?: boolean;
  breaking?: boolean;
}

export interface LoadedStory {
  data: CardData;
  storyId: string;
  shortId: string;
  slug: string;
  breaking: boolean;
  sources: SourceConfig[];
  /** article_images.id that may be used (social policy cleared), else null. */
  photoImageId: string | null;
  photoCredit: string | null;
  districts: string[];
  category: string;
  row: import("../feed/mapper").StoryRow;
  updatedAt: string;
}
