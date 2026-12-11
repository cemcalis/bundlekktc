import type { AiInputItem } from "./types";

/**
 * Excerpt hygiene before anything reaches a model. Feeds append boilerplate that small models happily turn into a
 * sentence about the article itself ("... ilk kez Teknoblog haberinde yer aldı"):
 *   "<title> haberi ilk önce Teknoblog üzerinde yayımlandı."   (WordPress feed footers)
 *   "Devamı için tıklayınız" / "Devamını okumak için tıklayın"  (read-more stubs)
 *   "[...]" / "[&hellip;]" and a trailing "..." cut mid-word.
 * Never adds words; titles are left alone.
 */
const BOILERPLATE = [
  /\s*[^.!?]{0,160}?(?<!\p{L})haberi ilk önce(?!\p{L})[^.!?]{0,80}?(?<!\p{L})(?:üzerinde|sitesinde|adresinde)\s+yayımlandı\.?/giu,
  /\s*(?:\.{2,}|…)?\s*Devam[ıi](?:nı okumak)?\s+için\s+tıklay[ıi]n(?:ız)?\.?/giu,
  /\s*\[(?:\.{3}|…|&hellip;)\]/gu,
  /\s*The post .{0,160}? appeared first on .{0,80}?\.?/gu,
];

export function cleanExcerpt(excerpt: string): string {
  let t = excerpt;
  for (const r of BOILERPLATE) t = t.replace(r, " ");
  return t.replace(/\s+/gu, " ").trim();
}

export function cleanItem<T extends Pick<AiInputItem, "excerpt">>(i: T): T {
  const excerpt = cleanExcerpt(i.excerpt);
  return excerpt === i.excerpt ? i : { ...i, excerpt };
}
