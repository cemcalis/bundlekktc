import { apiOrigin } from "@/lib/api/server";
import type { Briefing } from "./types";

export type BriefingResult = { ok: true; data: Briefing } | { ok: false; reason: "empty" | "error" };

/** Server-side GET /v1/briefing/today (ISR 2 min). 404 means "nothing to brief yet", anything else is an error. */
export async function loadBriefing(
  locale: string,
  scope: { district?: string; topic?: string } = {},
): Promise<BriefingResult> {
  const q = new URLSearchParams({ locale });
  if (scope.district) q.set("district", scope.district);
  if (scope.topic) q.set("topic", scope.topic);
  try {
    const res = await fetch(`${apiOrigin()}/v1/briefing/today?${q.toString()}`, {
      headers: { accept: "application/json", "accept-language": locale },
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 120, tags: ["briefing"] },
    });
    if (res.status === 404) return { ok: false, reason: "empty" };
    if (!res.ok) return { ok: false, reason: "error" };
    return { ok: true, data: (await res.json()) as Briefing };
  } catch {
    return { ok: false, reason: "error" };
  }
}
