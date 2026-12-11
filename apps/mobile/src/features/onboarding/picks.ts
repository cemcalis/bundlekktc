export const MAX_INTERESTS = 5;

/** Toggle an id in a pick list, never going past `max` (the oldest pick stays, the new one is ignored). */
export function togglePick(list: string[], id: string, max = MAX_INTERESTS): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return list.length >= max ? list : [...list, id];
}
