import { parseFeedDate } from "../../../lib";
import type { ImageCandidate, RawItem } from "../types";
import { clip, makeAdapter } from "./common";

type J = Record<string, unknown>;
const isObj = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const rendered = (v: unknown): string => (isObj(v) ? str(v.rendered) : str(v));

/** WordPress dates: *_gmt is UTC without a suffix; the local `date` is naive (site zone). */
function wpDate(post: J, key: "date" | "modified", zone: string): number | null {
  const gmt = str(post[`${key}_gmt`]);
  if (gmt) {
    const t = parseFeedDate(/[zZ]|[+-]\d{2}:?\d{2}$/.test(gmt) ? gmt : `${gmt}Z`);
    if (t !== null) return t;
  }
  const local = str(post[key]);
  return local ? parseFeedDate(local, { defaultZone: zone }) : null;
}

/** `GET <site>/wp-json/wp/v2/posts?per_page=20&_embed=1`. Featured media + term names come from _embedded. */
export function parseWpJson(body: string, zone = "Europe/Nicosia"): RawItem[] {
  const doc = JSON.parse(body) as unknown;
  if (!Array.isArray(doc)) throw new Error("not a wp-json posts array");
  const out: RawItem[] = [];
  for (const p of doc) {
    if (!isObj(p)) continue;
    const emb = isObj(p._embedded) ? p._embedded : {};
    const images: ImageCandidate[] = [];
    const media = Array.isArray(emb["wp:featuredmedia"]) ? emb["wp:featuredmedia"] : [];
    for (const m of media) {
      if (!isObj(m)) continue;
      const sizes = isObj(m.media_details) && isObj(m.media_details.sizes) ? m.media_details.sizes : {};
      const large = isObj(sizes.large) ? sizes.large : isObj(sizes.full) ? sizes.full : null;
      const url = str(m.source_url) || (large ? str(large.source_url) : "");
      if (url) {
        const md = isObj(m.media_details) ? m.media_details : {};
        images.push({
          url,
          kind: "wp-embed",
          width: typeof md.width === "number" ? md.width : null,
          height: typeof md.height === "number" ? md.height : null,
          credit:
            rendered(m.caption)
              .replace(/<[^>]*>/g, "")
              .trim()
              .slice(0, 120) || null,
          alt: str(m.alt_text) || null,
        });
      }
    }
    const terms = Array.isArray(emb["wp:term"]) ? emb["wp:term"].flat() : [];
    const cats = terms
      .filter(isObj)
      .filter((t) => t.taxonomy === "category")
      .map((t) => str(t.name))
      .filter(Boolean);
    const authors = Array.isArray(emb.author) ? emb.author : [];
    const a = authors.find(isObj);
    out.push({
      guid: rendered(p.guid) || (typeof p.id === "number" ? String(p.id) : null),
      url: str(p.link),
      title: rendered(p.title),
      descriptionHtml: rendered(p.excerpt) || null,
      contentHtml: clip(rendered(p.content)),
      publishedAt: wpDate(p, "date", zone),
      modifiedAt: wpDate(p, "modified", zone),
      author: a ? str(a.name) || null : null,
      categories: cats,
      images,
    });
  }
  return out;
}

export const wpJsonAdapter = makeAdapter("wp-json", (body, feed) => parseWpJson(body, feed.dateTimeZone), {
  accept: "application/json, */*;q=0.1",
});
