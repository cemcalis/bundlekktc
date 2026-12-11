/**
 * Message paths client components read (keeps the RSC payload small). Whole namespaces where most keys are used on
 * the client, single sub-trees where a namespace is mostly server-only (Rest.rehber, Pages.*, Company: -12 kB raw per
 * page). Rule: every `useTranslations("A.b")` in a "use client" file must be covered here (test/i18n-client.test.ts).
 */
export const CLIENT_NAMESPACES = [
  "Shell",
  "Ui",
  "Pages.search",
  "Pages.story.bar",
  "PushHelp",
  "Home.district",
  "Rest.rehber.hub",
  "Rest.me",
  "Rest.ask",
  "Rest.publisher",
  "Rest.ozet",
  "Parity",
  "Growth",
  "Engage",
  "ai",
  "state",
  "story",
  "action",
  "sensitive",
  "brand",
  "time",
] as const;

/** Copy only the listed dotted paths of the message tree (missing paths are skipped). */
export function pickMessages(
  all: Record<string, unknown>,
  paths: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const path of paths) {
    const parts = path.split(".");
    let src: unknown = all;
    for (const k of parts)
      src = src && typeof src === "object" ? (src as Record<string, unknown>)[k] : undefined;
    if (src === undefined) continue;
    let dst = out;
    for (const k of parts.slice(0, -1)) {
      if (typeof dst[k] !== "object" || dst[k] === null) dst[k] = {};
      dst = dst[k] as Record<string, unknown>;
    }
    dst[parts[parts.length - 1] as string] = src;
  }
  return out;
}
