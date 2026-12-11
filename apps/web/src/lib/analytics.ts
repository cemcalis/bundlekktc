"use client";

import type { EventName } from "@ada/shared";

/**
 * Anonymous product analytics (ARCHITECTURE §9): a random analytics id that is NOT the device token,
 * rotated every 30 days and on "delete my data"; opt-out is honoured before anything is queued.
 * Events carry ids/surface only (no free text). Everything is best effort and never throws.
 */
const ID_KEY = "ada-analytics-id";
const OPT_KEY = "ada-analytics-optout";
const ROTATE_MS = 30 * 86_400_000;

const mem: Record<string, string> = {};
function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return mem[k] ?? null;
  }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    if (v === null) delete mem[k];
    else mem[k] = v;
  }
}

function randomId(bytes = 16): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const analyticsEnabledByBuild = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED !== "false";

export function isOptedOut(): boolean {
  return !analyticsEnabledByBuild || read(OPT_KEY) === "1";
}

export function setOptOut(value: boolean) {
  write(OPT_KEY, value ? "1" : null);
  if (value) queue.length = 0;
}

export function getAnalyticsId(now = Date.now()): string {
  const raw = read(ID_KEY);
  if (raw) {
    const [id, at] = raw.split(".");
    if (id && at && now - Number(at) < ROTATE_MS) return id;
  }
  return rotateAnalyticsId(now);
}

export function rotateAnalyticsId(now = Date.now()): string {
  const id = randomId();
  write(ID_KEY, `${id}.${now}`);
  return id;
}

let sessionId: string | undefined;
type Ev = { name: EventName; at: string; props: Record<string, string | number | boolean> };
const queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

async function flush() {
  timer = undefined;
  if (queue.length === 0 || isOptedOut()) {
    queue.length = 0;
    return;
  }
  const events = queue.splice(0, 50);
  sessionId ??= randomId(8);
  try {
    await fetch("/api/v1/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ analyticsId: getAnalyticsId(), sessionId, platform: "web", events }),
    });
  } catch {
    /* analytics must never surface errors */
  }
}

export function track(name: EventName, props: Record<string, string | number | boolean> = {}) {
  if (typeof window === "undefined" || isOptedOut()) return;
  queue.push({ name, at: new Date().toISOString(), props });
  if (queue.length >= 20) void flush();
  else if (timer === undefined) timer = setTimeout(flush, 4000);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => void flush());
}
