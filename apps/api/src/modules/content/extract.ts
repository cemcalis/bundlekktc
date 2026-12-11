import * as cheerio from "cheerio";

const JUNK =
  "script,style,noscript,iframe,svg,form,nav,footer,header,aside,button,figure,.advert,.ads,.social,.share,.comments,.related";

/**
 * Readability-style extractor: picks the container with the most paragraph text (article/main
 * preferred), concatenates paragraph text, drops short link-heavy boilerplate. Pure, no network.
 */
export function extractArticleText(html: string, maxChars = 6000): string {
  const $ = cheerio.load(html);
  $(JUNK).remove();
  let best: { score: number; text: string } = { score: 0, text: "" };
  const candidates = $(
    "article, main, [itemprop=articleBody], .article-body, .post-content, .entry-content, .content, body",
  ).toArray();
  for (const el of candidates) {
    const node = $(el);
    const paras = node
      .find("p")
      .toArray()
      .map((p) => $(p).text().replace(/\s+/gu, " ").trim())
      .filter((t) => t.length >= 40);
    if (paras.length === 0) continue;
    const text = paras.join("\n\n");
    const linkLen = node
      .find("a")
      .toArray()
      .reduce((n, a) => n + $(a).text().length, 0);
    const score = text.length - linkLen * 2 + (el.tagName === "article" ? 200 : 0);
    if (score > best.score) best = { score, text };
  }
  return best.text.length > maxChars ? best.text.slice(0, maxChars) : best.text;
}
