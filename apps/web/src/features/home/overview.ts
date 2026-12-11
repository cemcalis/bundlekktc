import { REVALIDATE, tags } from "@/lib/api/cache";
import { apiOrigin } from "@/lib/api/server";

/** Subset of GET /v1/services/overview the home widgets use (every part is optional: degraded is normal). */
export interface Overview {
  district: string;
  generatedAt: string;
  weather?: {
    tempC: number;
    conditionLabel: string;
    minC?: number | null;
    maxC?: number | null;
    stale: boolean;
    fetchedAt: string;
  } | null;
  prayer?: {
    next?: { name: string; at: string } | null;
    times: Record<string, string>;
    stale?: boolean;
    fetchedAt?: string;
  } | null;
  pharmacies?: {
    items?: { name: string; district?: string; phone?: string | null }[];
    stale?: boolean;
    fetchedAt?: string;
  } | null;
}

/** Never throws: a dead services module must not take the home page down. */
export async function loadOverview(locale: string): Promise<Overview | null> {
  try {
    const res = await fetch(`${apiOrigin()}/v1/services/overview`, {
      headers: { "accept-language": locale },
      next: { revalidate: REVALIDATE.rehber, tags: [tags.services("overview")] },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Overview;
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
}
