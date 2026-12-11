import { z } from "zod";
import type { AdaDb } from "../../db";

/**
 * "Günün Özeti" widget payload (`GET /v1/widget/top?kind=briefing`): the newest published edition of the daily briefing,
 * its title and up to three headlines. Read-only, tiny. When no edition from the last two days is published, `items` is
 * empty and the widget shows only its "open the briefing" button: nothing is invented.
 */
export const WidgetBriefingSchema = z.object({
  v: z.literal(1),
  kind: z.literal("briefing"),
  generatedAt: z.string(),
  ttl: z.number().int(),
  locale: z.string(),
  brand: z.string(),
  hub: z.string(),
  briefing: z.string(),
  /** morning | evening of the edition shown, null when there is none. */
  edition: z.enum(["morning", "evening"]).nullable(),
  /** KKTC civil date of the edition (YYYY-MM-DD), null when there is none. */
  date: z.string().nullable(),
  title: z.string().max(140).nullable(),
  /** ISO time the edition was published. */
  publishedAt: z.string().nullable(),
  items: z.array(z.object({ headline: z.string().max(130), link: z.string() })).max(3),
});
export type WidgetBriefing = z.infer<typeof WidgetBriefingSchema>;

interface Row {
  date: string;
  edition: "morning" | "evening";
  title: string;
  items: string;
  published_at: string | null;
}

export function buildBriefing(
  sqlite: AdaDb["sqlite"],
  o: {
    now: number;
    generatedAt: string;
    ttl: number;
    locale: string;
    brand: string;
    hub: string;
    briefing: string;
    scheme: string;
  },
): WidgetBriefing {
  let row: Row | undefined;
  try {
    row = sqlite
      .prepare(
        `SELECT date, edition, title, items, published_at FROM digests WHERE state = 'published'
         ORDER BY date DESC, CASE edition WHEN 'evening' THEN 1 ELSE 0 END DESC LIMIT 1`,
      )
      .get() as Row | undefined;
  } catch {
    row = undefined; // module without the digests table (minimal test app)
  }
  const fresh = row ? o.now - Date.parse(`${row.date}T00:00:00Z`) < 3 * 86_400_000 : false;
  const picked = fresh ? row : undefined;
  let items: { headline: string; link: string }[] = [];
  if (picked) {
    try {
      const raw = JSON.parse(picked.items) as { storyShortId?: string; headline?: string }[];
      items = raw
        .filter((i) => i.storyShortId && i.headline)
        .slice(0, 3)
        .map((i) => ({
          headline: String(i.headline).slice(0, 130),
          link: `${o.scheme}://story/${i.storyShortId}`,
        }));
    } catch {
      items = [];
    }
  }
  return WidgetBriefingSchema.parse({
    v: 1,
    kind: "briefing",
    generatedAt: o.generatedAt,
    ttl: o.ttl,
    locale: o.locale,
    brand: o.brand,
    hub: o.hub,
    briefing: o.briefing,
    edition: picked?.edition ?? null,
    date: picked?.date ?? null,
    title: picked?.title ?? null,
    publishedAt: picked?.published_at ?? null,
    items,
  });
}
