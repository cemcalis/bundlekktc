import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { APP_VERSION, PLATFORM } from "@/lib/env";
import { KEYS, removeKey } from "@/lib/storage";
import { api, getApiLocale, setUnauthorizedHandler } from "./api";
import { tokenStore } from "./token-store";

/**
 * Lazy anonymous device profile (ARCHITECTURE section 9): nothing is created on install. The first
 * follow / mute / bookmark / push opt-in calls `ensureDevice()`. The token lives in SecureStore and
 * is only ever sent as the Authorization header to our API (never in analytics).
 */
type State = { loaded: boolean; hasDevice: boolean };
let state: State = { loaded: false, hasDevice: false };
const listeners = new Set<() => void>();
const set = (s: State) => {
  state = s;
  for (const l of listeners) l();
};

let loading: Promise<void> | null = null;
export function loadDeviceState(): Promise<void> {
  loading ??= tokenStore.get().then((t) => set({ loaded: true, hasDevice: !!t }));
  return loading;
}

let creating: Promise<string> | null = null;
export function ensureDevice(): Promise<string> {
  creating ??= (async () => {
    const existing = await tokenStore.get();
    if (existing) {
      set({ loaded: true, hasDevice: true });
      return existing;
    }
    const locale = getApiLocale() as "tr" | "en" | "de" | "ru" | "ar" | "fa" | "el" | "fr";
    const created = await api.devices.create({ platform: PLATFORM, locale, appVersion: APP_VERSION });
    await tokenStore.set(created.token);
    await AsyncStorage.setItem(KEYS.deviceId, created.deviceId);
    set({ loaded: true, hasDevice: true });
    return created.token;
  })().finally(() => {
    creating = null;
  });
  return creating;
}

/** After DELETE /devices/me (or when the server says the token is gone). */
export async function forgetDevice(): Promise<void> {
  await tokenStore.clear();
  await removeKey(KEYS.deviceId);
  set({ loaded: true, hasDevice: false });
}

let recovering: Promise<string> | null = null;
setUnauthorizedHandler((stale) => {
  recovering ??= (async () => {
    const current = await tokenStore.get();
    if (current && current !== stale) return current; // another request already re-registered
    await forgetDevice();
    return ensureDevice();
  })().finally(() => {
    recovering = null;
  });
  return recovering;
});

export function useDeviceState(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
