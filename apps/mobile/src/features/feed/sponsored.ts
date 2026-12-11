import type { StoryCard } from "@ada/shared";

export interface SponsoredSlot {
  story: StoryCard;
  sponsor: string;
}

/**
 * Sponsored slot hook. Returns nothing until the API ships `config.features.sponsors` creatives;
 * the feed already reserves the slot every `SPONSOR_EVERY` stories and renders `variant="sponsored"`.
 */
export const SPONSOR_EVERY = 8;
export function useSponsoredSlot(_enabled: boolean): SponsoredSlot | null {
  return null;
}

export function withSponsored(stories: readonly StoryCard[], slot: SponsoredSlot | null): StoryCard[] {
  if (!slot || stories.length <= SPONSOR_EVERY) return [...stories];
  const out = [...stories];
  out.splice(SPONSOR_EVERY, 0, slot.story);
  return out;
}
