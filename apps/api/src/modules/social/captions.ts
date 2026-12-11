import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brand } from "@ada/shared";
import { catLabel, type ServicesData } from "./data";

export type Lang = "tr" | "en";
export type CaptionPlatform =
  | "instagram_story"
  | "instagram_post"
  | "instagram_carousel"
  | "facebook_post"
  | "whatsapp_message"
  | "whatsapp_digest";
export type CaptionKind =
  | "standard"
  | "breaking"
  | "digest_morning"
  | "digest_evening"
  | "weekly_recap"
  | "services_daily"
  | "pharmacy_duty"
  | "weather_alert";

export interface TemplateFile {
  locale: Lang;
  aiLabel: string[];
  emoji: {
    standard: { max: number; byCategory: Record<string, string> };
    breaking: { symbol: string };
    digest: { numbered: string[] };
    neverFor: string[];
  };
  length: Record<string, number>;
  hashtags: {
    instagram: {
      min: number;
      max: number;
      base: string[];
      category: Record<string, string[]>;
      district: Record<string, string[]>;
    };
    facebook: { max: number; category: Record<string, string[]> };
  };
  templates: Record<CaptionPlatform, Record<CaptionKind, string[]>>;
}

const cache = new Map<Lang, TemplateFile>();
export function loadTemplates(lang: Lang = "tr"): TemplateFile {
  const hit = cache.get(lang);
  if (hit) return hit;
  const name = `caption-templates.${lang}.json`;
  const candidates = [
    fileURLToPath(new URL(`../../../data/social/${name}`, import.meta.url)),
    resolve(process.cwd(), `data/social/${name}`),
    resolve(process.cwd(), `apps/api/data/social/${name}`),
  ];
  const path = candidates.find((p) => existsSync(p)) ?? (candidates[0] as string);
  const file = JSON.parse(readFileSync(path, "utf8")) as TemplateFile;
  cache.set(lang, file);
  return file;
}

/** Deterministic variant choice so the same subject always gets the same wording. */
export function pick<T>(items: T[], seed: string): T {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return items[Math.abs(h) % items.length] as T;
}

const clean = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .replace(/[*_~`]/g, "")
    .trim();
const cut = (s: string, n: number) =>
  s.length <= n
    ? s
    : `${s
        .slice(0, n - 1)
        .replace(/[\s,;:.\-–—]+\S*$/u, "")
        .trim()}…`;

export function fill(tpl: string, vars: Record<string, string>): string {
  const out: string[] = [];
  for (const line of tpl.split("\n")) {
    let drop = false;
    const l = line.replace(/\{(\w+)\}/g, (_m, k: string) => {
      const v = vars[k] ?? "";
      if (!v) drop = true;
      return v;
    });
    if (!drop) out.push(l.replace(/\s+$/g, ""));
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function hashtagsFor(
  platform: "instagram" | "facebook",
  category: string,
  districts: string[],
  lang: Lang = "tr",
): string[] {
  const t = loadTemplates(lang).hashtags;
  const brandTag = `#${brand.name.replace(/\s+/g, "")}`;
  if (platform === "facebook")
    return [...new Set(t.facebook.category[category] ?? [])].slice(0, t.facebook.max);
  const ig = t.instagram;
  const list = [
    ...districts.slice(0, 2).flatMap((d) => (ig.district[d] ?? []).slice(0, 1)),
    ...(ig.category[category] ?? ig.category.gundem ?? []),
    ...ig.base.map((b) => b.replace("{brand}", brandTag.slice(1)).replace(/^(?!#)/, "#")),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of list) {
    const k = h.toLocaleLowerCase("tr-TR");
    if (!seen.has(k)) {
      seen.add(k);
      out.push(h);
    }
  }
  return out.slice(0, ig.max);
}

export interface CaptionInput {
  platform: CaptionPlatform;
  kind: CaptionKind;
  lang?: Lang;
  /** Variant seed (subject id) */
  seed: string;
  headline?: string;
  summary?: string;
  source?: string;
  sourcesCount?: number;
  time?: string;
  date?: string;
  /** Digest / recap headlines */
  items?: string[];
  /** Services / pharmacy lines */
  lines?: string[];
  link?: string;
  ai?: boolean;
  category?: string;
  districts?: string[];
  sensitiveClass?: string | null;
}
export interface Caption {
  text: string;
  hashtags: string[];
  variant: number;
}

export function buildCaption(i: CaptionInput): Caption {
  const lang = i.lang ?? "tr";
  const t = loadTemplates(lang);
  const variants = t.templates[i.platform][i.kind];
  const idx = variants.indexOf(pick(variants, `${i.seed}:${i.kind}`));
  const tpl = variants[idx] as string;
  const wa = i.platform.startsWith("whatsapp");
  const ig = i.platform.startsWith("instagram");
  const hashtags =
    ig && i.platform !== "instagram_story"
      ? hashtagsFor("instagram", i.category ?? "gundem", i.districts ?? [], lang)
      : [];
  const numbered = t.emoji.digest.numbered;
  const items = (i.items ?? [])
    .slice(0, 5)
    .map((h, n) => `${wa || ig ? (numbered[n] ?? `${n + 1}.`) : `${n + 1}.`} ${clean(h)}`);
  const vars: Record<string, string> = {
    headline: i.headline
      ? wa
        ? `*${cut(clean(i.headline), t.length.headlineClamp ?? 140)}*`
        : cut(clean(i.headline), t.length.headlineClamp ?? 140)
      : "",
    summary: i.summary ? cut(clean(i.summary), t.length.summaryClamp ?? 180) : "",
    source: i.source ? (wa ? `_${clean(i.source)}_` : clean(i.source)) : "",
    sources_count: i.sourcesCount && i.sourcesCount > 1 ? String(i.sourcesCount) : "",
    time: i.time ?? "",
    date: i.date ?? "",
    items: items.join("\n"),
    lines: (i.lines ?? []).map(clean).join("\n"),
    link: ig ? "" : (i.link ?? ""),
    ai_label: i.ai ? pick(t.aiLabel, `${i.seed}:ai`) : "",
    hashtags: hashtags.join(" "),
    category: i.category ? catLabel(i.category) : "",
    brand: brand.name,
  };
  let text = fill(tpl, vars);
  // emoji policy
  const lines = text.split("\n");
  const blocked = i.sensitiveClass && t.emoji.neverFor.includes(i.sensitiveClass);
  if (!blocked) {
    if (i.kind === "breaking" || i.kind === "weather_alert") {
      lines[0] = `${t.emoji.breaking.symbol} ${wa ? `*${lines[0]}*` : lines[0]}`;
    } else if (i.kind === "standard" && t.emoji.standard.max > 0) {
      const e = t.emoji.standard.byCategory[i.category ?? ""];
      if (e) lines[0] = `${e} ${lines[0]}`;
    }
  }
  text = lines.join("\n");
  // length rules
  const max = ig
    ? t.length.instagram_caption
    : wa
      ? i.platform === "whatsapp_digest"
        ? t.length.whatsapp_digest
        : t.length.whatsapp_message
      : t.length.facebook_post;
  if (text.length > (max ?? 2200) && hashtags.length) text = text.replace(vars.hashtags as string, "").trim();
  if (text.length > (max ?? 2200)) text = cut(text, max ?? 2200);
  const fbTags =
    i.platform === "facebook_post" && i.kind === "standard"
      ? hashtagsFor("facebook", i.category ?? "gundem", [], lang)
      : [];
  if (fbTags.length) text = `${text}\n${fbTags.join(" ")}`;
  return { text, hashtags: ig ? hashtags : fbTags, variant: idx };
}

/** Lines for services_daily / pharmacy_duty captions from the Rehber snapshot. */
export function servicesLines(sv: ServicesData, which: "services" | "pharmacy"): string[] {
  const out: string[] = [];
  if (which === "services") {
    if (sv.weather.length) out.push(`Hava: ${sv.weather.map((w) => `${w.city} ${w.t}°`).join(", ")}`);
    if (sv.fx.length) out.push(`Kur: ${sv.fx.map((r) => `${r.k} ₺${r.v}`).join(" · ")}`);
  }
  if (sv.pharmacies.length) {
    out.push(...sv.pharmacies.map((p) => `Nöbetçi eczane, ${p.d}: ${p.n}${p.p ? ` (${p.p})` : ""}`));
  }
  out.push(`${sv.sourceNote} · Son kontrol ${sv.updated}`);
  return out;
}
