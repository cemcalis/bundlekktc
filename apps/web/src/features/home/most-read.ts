import { apiOrigin } from "@/lib/api/server";

/**
 * Short ids of the stories readers really opened most in the last 48 h (`/v1/services/most-read`; the API applies
 * the minimum-reads rule). Never throws and never delays the page: a failure is an empty list = no label.
 */
export async function loadMostRead(): Promise<Set<string>> {
  try {
    const res = await fetch(`${apiOrigin()}/v1/services/most-read`, {
      next: { revalidate: 300, tags: ["most-read"] },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return new Set();
    const j = (await res.json()) as { items?: { shortId?: unknown }[] };
    return new Set((j.items ?? []).map((i) => i.shortId).filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}
