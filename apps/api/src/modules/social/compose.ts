import { articlePath, brand, type CategorySlug, storyPath } from "@ada/shared";
import { buildCaption, type CaptionKind, type CaptionPlatform, type Lang, servicesLines } from "./captions";
import { loadArticle, loadDigest, loadServices, loadStory } from "./data";
import { type LinkChannel, type ShortLink, shortLinkFor } from "./links";
import { autopostCheck, type Verdict } from "./policy";
import { kktcDate, kktcLongDate } from "./time";
import type { CardFormat, SocialDeps, SocialSubject } from "./types";

export type PostChannel = "instagram" | "facebook" | "whatsapp";
export type SubjectKind = "story" | "article" | "digest" | "services" | "recap";

export interface ComposeInput {
  channel: PostChannel;
  format: string;
  subjectKind: SubjectKind;
  subjectId?: string | null;
  kind?: CaptionKind;
  lang?: Lang;
}
export interface Composed {
  caption: string;
  hashtags: string[];
  link: ShortLink | null;
  /** Card subjects to render as media (in order), with their format. */
  media: { subject: SocialSubject; fmt: CardFormat }[];
  verdict: Verdict;
  ai: boolean;
}

export function captionPlatform(
  channel: PostChannel,
  format: string,
  subjectKind: SubjectKind,
): CaptionPlatform {
  if (channel === "instagram")
    return format === "story"
      ? "instagram_story"
      : format === "carousel"
        ? "instagram_carousel"
        : "instagram_post";
  if (channel === "facebook") return "facebook_post";
  return subjectKind === "story" || subjectKind === "article" ? "whatsapp_message" : "whatsapp_digest";
}

const digestRef = (id: string | null | undefined): { edition: "morning" | "evening"; date?: string } => {
  const [e, d] = (id ?? "morning").split(":");
  return { edition: e === "evening" ? "evening" : "morning", ...(d ? { date: d } : {}) };
};

/** Build caption, short link and media list for a post. Pure of side effects except minting short links. */
export function compose(deps: SocialDeps, i: ComposeInput): Composed {
  const lang = i.lang ?? "tr";
  const platform = captionPlatform(i.channel, i.format, i.subjectKind);
  const linkChannel: LinkChannel = i.channel;
  const now = deps.clock.now();

  if (i.subjectKind === "story" || i.subjectKind === "article") {
    const ref = i.subjectId ?? "";
    if (i.subjectKind === "article") {
      const a = loadArticle(deps, ref, "social");
      if (!a) throw new Error(`article not found: ${ref}`);
      const link = shortLinkFor(
        deps,
        {
          kind: "article",
          id: a.shortId,
          path: articlePath(a.category as CategorySlug, a.slug, a.shortId),
          campaign: i.kind ?? "standard",
        },
        linkChannel,
      );
      const c = buildCaption({
        platform,
        kind: i.kind ?? "standard",
        lang,
        seed: a.shortId,
        headline: a.data.headline,
        summary: a.data.summary,
        source: a.data.source,
        time: a.data.time,
        link: link.url,
        category: a.category,
      });
      return {
        caption: c.text,
        hashtags: c.hashtags,
        link,
        media: [{ subject: { kind: "article", ref }, fmt: fmtFor(i) }],
        verdict: { ok: true, reasons: [] },
        ai: false,
      };
    }
    const s = loadStory(deps, ref, "social");
    if (!s) throw new Error(`story not found: ${ref}`);
    const kind: CaptionKind = i.kind ?? (s.breaking ? "breaking" : "standard");
    const link = shortLinkFor(
      deps,
      { kind: "story", id: s.shortId, path: storyPath(s.slug, s.shortId), campaign: kind },
      linkChannel,
    );
    const c = buildCaption({
      platform,
      kind,
      lang,
      seed: s.shortId,
      headline: s.data.headline,
      summary: s.data.summary,
      source: s.data.source,
      sourcesCount: s.data.sourceCount,
      time: s.data.time,
      link: link.url,
      ai: !!s.data.ai,
      category: s.category,
      districts: s.districts,
      sensitiveClass: s.row.sensitive_class,
    });
    return {
      caption: c.text,
      hashtags: c.hashtags,
      link,
      media: [{ subject: { kind: "story", ref: s.shortId }, fmt: fmtFor(i) }],
      verdict: autopostCheck(deps, s),
      ai: !!s.data.ai,
    };
  }

  if (i.subjectKind === "digest") {
    const { edition, date } = digestRef(i.subjectId);
    const dg = loadDigest(deps, edition, date);
    if (!dg) throw new Error(`digest not found: ${i.subjectId}`);
    const ymd = date ?? kktcDate(now);
    const link = shortLinkFor(
      deps,
      {
        kind: "digest",
        id: `${edition}:${ymd}`,
        path: `/ozet/${ymd}/${edition === "morning" ? "sabah" : "aksam"}`,
        campaign: `digest_${edition}`,
      },
      linkChannel,
    );
    const c = buildCaption({
      platform,
      kind: edition === "morning" ? "digest_morning" : "digest_evening",
      lang,
      seed: `${edition}:${ymd}`,
      date: dg.date,
      items: dg.items.map((x) => x.loaded.data.headline),
      link: link.url,
      ai: dg.items.some((x) => x.loaded.data.ai),
      category: "gundem",
    });
    const slides: SocialSubject[] = [
      { kind: "digest", edition, ...(date ? { date } : {}), slide: "cover" },
      ...dg.items.map(
        (_, n): SocialSubject => ({ kind: "digest", edition, ...(date ? { date } : {}), slide: n + 1 }),
      ),
      { kind: "digest", edition, ...(date ? { date } : {}), slide: "cta" },
    ];
    const media =
      i.format === "carousel"
        ? slides.map((subject) => ({ subject, fmt: "portrait" as CardFormat }))
        : [{ subject: slides[0] as SocialSubject, fmt: "portrait" as CardFormat }];
    return {
      caption: c.text,
      hashtags: c.hashtags,
      link,
      media,
      verdict: { ok: true, reasons: [] },
      ai: false,
    };
  }

  if (i.subjectKind === "services") {
    const sv = loadServices(deps);
    const ymd = kktcDate(now);
    const link = shortLinkFor(
      deps,
      { kind: "services", id: `daily:${ymd}`, path: "/rehber", campaign: "services_daily" },
      linkChannel,
    );
    const kind: CaptionKind = i.kind ?? "services_daily";
    const c = buildCaption({
      platform,
      kind,
      lang,
      seed: `services:${ymd}`,
      date: kktcLongDate(now),
      lines: sv ? servicesLines(sv, kind === "pharmacy_duty" ? "pharmacy" : "services") : [],
      link: link.url,
      category: "yasam",
    });
    return {
      caption: c.text,
      hashtags: c.hashtags,
      link,
      media: [
        { subject: { kind: "rehber", rehber: "gunluk" }, fmt: i.format === "story" ? "story" : "portrait" },
      ],
      verdict: sv ? { ok: true, reasons: [] } : { ok: false, reasons: ["no-service-data"] },
      ai: false,
    };
  }

  // recap: text plus the cover card of the latest evening digest (falls back to morning)
  const items = loadWeeklyTop(deps);
  const ymd = kktcDate(now);
  const link = shortLinkFor(
    deps,
    { kind: "recap", id: `week:${ymd}`, path: "/", campaign: "weekly_recap" },
    linkChannel,
  );
  const c = buildCaption({
    platform,
    kind: "weekly_recap",
    lang,
    seed: `recap:${ymd}`,
    date: kktcLongDate(now),
    items,
    link: link.url,
    category: "gundem",
  });
  return {
    caption: c.text,
    hashtags: c.hashtags,
    link,
    media: [{ subject: { kind: "category", slug: "gundem" }, fmt: "portrait" }],
    verdict: items.length ? { ok: true, reasons: [] } : { ok: false, reasons: ["no-stories"] },
    ai: false,
  };
}

const fmtFor = (i: ComposeInput): CardFormat =>
  i.format === "story" || i.format === "square" || i.format === "og" ? i.format : "portrait";

/** Headlines of the most-read eligible stories of the last 7 days. */
export function loadWeeklyTop(deps: SocialDeps, n = 5): string[] {
  const since = new Date(deps.clock.now() - 7 * 86_400_000).toISOString();
  const rows = deps.db.sqlite
    .prepare(
      "SELECT short_id FROM stories WHERE state = 'visible' AND last_published_at >= ? AND region = 'kktc' ORDER BY heat DESC, popularity DESC LIMIT 25",
    )
    .all(since) as { short_id: string }[];
  const out: string[] = [];
  for (const r of rows) {
    const s = loadStory(deps, r.short_id, "social");
    // weekly recap is not "fresh news": only the topic/sensitivity gates matter, not the 12 h age rule
    if (!s) continue;
    const v = autopostCheck(deps, s);
    if (v.ok || v.reasons.every((x) => x === "older-than-12h")) out.push(s.data.headline);
    if (out.length >= n) break;
  }
  return out;
}

void brand;
