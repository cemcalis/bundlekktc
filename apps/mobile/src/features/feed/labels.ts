import type { StoryCard } from "@ada/shared";

/**
 * Honest card labels. Each one is earned by real data and shown on at most one card line:
 *  - mostRead: the story is in the server's real "most read" list (reads counted from readers, min reads applied)
 *  - forYou:   the server says this card is here because of something the reader follows
 *  - featured: an editor/rank flag (`flags.featured`)
 * Nothing is guessed from heat, and a quiet day shows no label at all.
 */
export type LabelKind = "mostRead" | "forYou" | "featured";

const FOLLOW_REASONS = new Set(["follow-source", "follow-topic", "follow-district", "follow-category"]);

export function labelFor(story: StoryCard, mostRead: ReadonlySet<string>): LabelKind | null {
  if (story.flags.breaking) return null; // the breaking chip already says it
  if (mostRead.has(story.shortId)) return "mostRead";
  if (story.reason && FOLLOW_REASONS.has(story.reason.kind)) return "forYou";
  if (story.flags.featured) return "featured";
  return null;
}
