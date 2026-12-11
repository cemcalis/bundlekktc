import type { StoryCard } from "@ada/shared";

/**
 * Honest card labels (same rules as the app): each one is earned by real data, nothing is guessed from heat.
 *  - mostRead: in the server's real "most read" list (reads counted from readers, minimum applied)
 *  - forYou:   the server says the card is here because of something the reader follows
 *  - featured: editor / rank flag
 */
export type LabelKind = "mostRead" | "forYou" | "featured";
const FOLLOW_REASONS = new Set(["follow-source", "follow-topic", "follow-district", "follow-category"]);

export function labelFor(story: StoryCard, mostRead: ReadonlySet<string>): LabelKind | null {
  if (story.flags.breaking) return null;
  if (mostRead.has(story.shortId)) return "mostRead";
  if (story.reason && FOLLOW_REASONS.has(story.reason.kind)) return "forYou";
  if (story.flags.featured) return "featured";
  return null;
}
