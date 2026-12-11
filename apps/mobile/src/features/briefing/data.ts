import { useQuery } from "@tanstack/react-query";
import { API_URL } from "@/lib/env";
import { readJson, writeJson } from "@/lib/storage";
import type { Briefing } from "./types";

const LAST_KEY = "ada.f.briefing.last";
const TIMEOUT_MS = 15_000;

export interface BriefingScope {
  district?: string | null;
  topic?: string | null;
}

/** GET /v1/briefing/today. 404 (nothing to brief yet) resolves to null; the last good copy is kept for offline. */
export async function fetchBriefing(locale: string, scope: BriefingScope): Promise<Briefing | null> {
  const q = new URLSearchParams({ locale });
  if (scope.district) q.set("district", scope.district);
  if (scope.topic) q.set("topic", scope.topic);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}/v1/briefing/today?${q.toString()}`, {
      signal: ctl.signal,
      headers: { accept: "application/json", "accept-language": locale },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`briefing ${res.status}`);
    const body = (await res.json()) as Briefing;
    if (!scope.district && !scope.topic) void writeJson(LAST_KEY, body);
    return body;
  } catch (e) {
    if (!scope.district && !scope.topic) {
      const cached = await readJson<Briefing | null>(LAST_KEY, null);
      // Only today's copy: an old briefing read aloud as "today" would be wrong.
      if (
        cached &&
        cached.date === new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Nicosia" }).format(new Date())
      )
        return cached;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export function useBriefing(locale: string, scope: BriefingScope = {}, enabled = true) {
  return useQuery({
    queryKey: ["briefing", locale, scope.district ?? "", scope.topic ?? ""],
    queryFn: () => fetchBriefing(locale, scope),
    enabled,
    // An empty answer (404) must not stick for ten minutes: the briefing appears as soon as the server builds it.
    staleTime: (q) => (q.state.data ? 10 * 60_000 : 30_000),
    retry: 1,
  });
}
