export const REGIONS = ["kktc", "tr", "world"] as const;
export type Region = (typeof REGIONS)[number];
export const DEFAULT_REGION: Region = "kktc";

export const REGION_LABELS: Record<Region, { tr: string; en: string }> = {
  kktc: { tr: "KKTC", en: "Northern Cyprus" },
  tr: { tr: "Türkiye", en: "Türkiye" },
  world: { tr: "Dünya", en: "World" },
};
