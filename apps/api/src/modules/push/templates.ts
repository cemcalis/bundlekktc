import { createTranslator, toLowerTr, toUpperTr } from "@ada/shared";

const BODY: Record<string, { digest: string; digestMore: string; important: string }> = {
  tr: {
    digest: "Bugünün öne çıkan haberleri hazır.",
    digestMore: "ve {n} haber daha",
    important: "Önemli haber",
  },
  en: { digest: "Today's top stories are ready.", digestMore: "and {n} more", important: "Important" },
};
const bodyFor = (locale: string) => BODY[locale] ?? BODY.en ?? { digest: "", digestMore: "", important: "" };

const clamp = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Shouting openers a notification title already says ("Son dakika" is the title itself). */
const OPENER =
  /^\s*(?:\W{0,3})(?:son\s+dak[iİıI]ka|flaş|flas|şok|sok|acil|dikkat|kritik|breaking(?:\s+news)?|just\s+in|urgent|alert)\s*[:!\-–—|.]*\s*/i;
const EMOJI = /\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu;

/**
 * Calm rewrite for push bodies (deterministic, never invents words): drops emoji and shouting openers, collapses
 * repeated punctuation, turns SHOUTING (mostly capitals) into sentence case and a trailing "!" into ".".
 * The meaning, names and numbers are untouched; if nothing is left the original headline is used.
 */
export function calmText(headline: string, locale = "tr"): string {
  const lang = createTranslator(locale).locale;
  let t = headline.replace(EMOJI, " ").replace(/\s+/g, " ").trim();
  const stripped = t.replace(OPENER, "").trim();
  if (stripped.length >= 12) t = stripped;
  t = t
    .replace(/([!?])\1+/g, "$1")
    .replace(/[!?]{2,}/g, "?")
    .replace(/\.{4,}/g, "...");
  const letters = t.replace(/[^\p{L}]/gu, "");
  const upper = [...letters].filter(
    (c) => c === (lang === "tr" ? toUpperTr(c) : c.toUpperCase()) && c !== c.toLowerCase(),
  ).length;
  if (letters.length >= 8 && upper / letters.length > 0.7) {
    const lower = lang === "tr" ? toLowerTr(t) : t.toLowerCase();
    const first = [...lower][0] ?? "";
    t = (lang === "tr" ? toUpperTr(first) : first.toUpperCase()) + [...lower].slice(1).join("");
  }
  t = t.replace(/!+$/, ".").trim();
  return t || headline.trim();
}

/** Title from the shared i18n dictionary (user -> en -> tr fallback), body = neutral headline (no personal data). */
export function breakingMessage(
  locale: string,
  headline: string,
  o: { calm?: boolean } = {},
): { title: string; body: string } {
  const t = createTranslator(locale);
  const text = o.calm === false ? headline.trim() : calmText(headline, locale);
  return { title: t("story.breaking"), body: clamp(text, 140) };
}

/** "Önemli haber" tier: same calm body, a quieter title. */
export function importantMessage(
  locale: string,
  headline: string,
  o: { calm?: boolean } = {},
): { title: string; body: string } {
  const text = o.calm === false ? headline.trim() : calmText(headline, locale);
  return { title: bodyFor(createTranslator(locale).locale).important, body: clamp(text, 140) };
}

export function digestMessage(
  locale: string,
  headline: string | null,
  more: number,
): { title: string; body: string } {
  const t = createTranslator(locale);
  const b = bodyFor(createTranslator(locale).locale);
  if (!headline) return { title: t("feed.digest"), body: b.digest };
  const tail = more > 0 ? ` (${b.digestMore.replace("{n}", String(more))})` : "";
  return { title: t("feed.digest"), body: `${clamp(calmText(headline, locale), 120)}${tail}` };
}
