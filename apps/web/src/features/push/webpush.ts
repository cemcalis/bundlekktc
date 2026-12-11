"use client";

import type { Prefs } from "@ada/shared";
import { deviceApi } from "@/lib/device";

/** Browser side of Web Push: capability checks, subscribe/unsubscribe, value gate for the opt-in prompt. */

export type PushState = "unsupported" | "denied" | "subscribed" | "idle";

export function webPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (matchMedia("(display-mode: standalone)").matches || "standalone" in navigator);

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!webPushSupported()) return null;
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export async function currentPushState(): Promise<PushState> {
  if (!webPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "subscribed" : "idle";
}

export function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replaceAll("-", "+").replaceAll("_", "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type SubscribeError = "unsupported" | "denied" | "unavailable" | "failed";
export class PushError extends Error {
  constructor(readonly code: SubscribeError) {
    super(code);
  }
}

/** Asks permission, subscribes with the server's VAPID key, registers the subscription and the chosen kinds. */
export async function subscribeWebPush(opts: {
  ensureDevice: () => Promise<boolean>;
  kinds: { breaking: boolean; digest: boolean };
}): Promise<void> {
  if (!webPushSupported()) throw new PushError("unsupported");
  const res = await fetch("/api/v1/push/web-key").catch(() => null);
  const key = res?.ok ? ((await res.json()) as { publicKey: string | null }).publicKey : null;
  if (!key) throw new PushError("unavailable");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new PushError("denied");
  const reg = await registration();
  if (!reg) throw new PushError("failed");
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    }));
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new PushError("failed");
  if (!(await opts.ensureDevice())) throw new PushError("failed");
  const api = deviceApi();
  await api.devices.setPushToken({
    kind: "webpush",
    platform: "web",
    token: json.endpoint,
    subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
  });
  await api.devices.patchPrefs({ push: { ...opts.kinds } } as unknown as Partial<Prefs>);
}

export async function unsubscribeWebPush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  await sub?.unsubscribe();
  await deviceApi()
    .devices.removePushToken()
    .catch(() => undefined);
}

/* ---- value gate: ask only after the reader has seen real value (never on first visit) ---- */
const VALUE_KEY = "ada-push-value";
const DISMISS_KEY = "ada-push-dismissed";
const VALUE_NEEDED = 3;
const DISMISS_DAYS = 30;

const safeGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const safeSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

/** Count one meaningful read (story opened, Kısa card seen, save). */
export function noteValue(): number {
  const n = Number(safeGet(VALUE_KEY) ?? 0) + 1;
  safeSet(VALUE_KEY, String(n));
  return n;
}
export const valueSeen = (needed = VALUE_NEEDED) => Number(safeGet(VALUE_KEY) ?? 0) >= needed;
export function dismissPrompt() {
  safeSet(DISMISS_KEY, String(Date.now()));
}
export function promptDismissed(now = Date.now()): boolean {
  const t = Number(safeGet(DISMISS_KEY) ?? 0);
  return t > 0 && now - t < DISMISS_DAYS * 86_400_000;
}
