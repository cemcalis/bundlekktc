import { AppState } from "react-native";
import { createBatcher, type EventName, type PropValue, shouldRotateId } from "@/lib/analytics-batcher";
import { APP_VERSION, PLATFORM } from "@/lib/env";
import { randomId } from "@/lib/id";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import { api } from "./api";

/**
 * Privacy-first analytics: events carry ids/surface/position only; the analytics id is random,
 * rotates every 30 days (and on "delete my data") and is NEVER the device token. The batcher
 * flushes at 50 events / 10 s and when the app goes to the background.
 */
let enabled = true;
export const setAnalyticsEnabled = (v: boolean) => {
  enabled = v;
};

const sessionId = randomId(8);
let idCache: { id: string; createdAt: string } | null = null;

async function analyticsId(): Promise<string> {
  const now = Date.now();
  idCache ??= await readJson<{ id: string; createdAt: string } | null>(KEYS.analyticsId, null);
  if (!idCache || shouldRotateId(idCache.createdAt, now)) {
    idCache = { id: randomId(16), createdAt: new Date(now).toISOString() };
    await writeJson(KEYS.analyticsId, idCache);
  }
  return idCache.id;
}

export async function resetAnalyticsId(): Promise<void> {
  idCache = null;
  await writeJson(KEYS.analyticsId, null);
  batcher.clear();
}

const batcher = createBatcher({
  enabled: () => enabled,
  send: async (events) => {
    await api.events({
      analyticsId: await analyticsId(),
      sessionId,
      platform: PLATFORM,
      appVersion: APP_VERSION,
      events,
    });
  },
});

export function track(name: EventName, props?: Record<string, PropValue | null | undefined>): void {
  batcher.track(name, props);
}

let installed = false;
export function installAnalytics(): void {
  if (installed) return;
  installed = true;
  AppState.addEventListener("change", (s) => {
    if (s !== "active") void batcher.flush();
  });
  track("app_open");
}
