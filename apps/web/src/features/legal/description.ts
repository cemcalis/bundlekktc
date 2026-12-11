const plain = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** First real paragraph (no template placeholders, 60+ chars) cut on a word; the title when none fits. */
export function legalDescription(html: string, fallback: string): string {
  const p = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => plain(m[1] ?? ""))
    .find((t) => t.length >= 60 && !t.includes("{{"));
  if (!p) return fallback;
  if (p.length <= 155) return p;
  return `${p
    .slice(0, 154)
    .replace(/\s+\S*$/, "")
    .replace(/[\s,;:.]+$/, "")}…`;
}
