import AsyncStorage from "@react-native-async-storage/async-storage";

/** AsyncStorage helpers that never throw (private mode, quota, corrupted JSON). */
export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* best effort */
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    /* best effort */
  }
}

export const KEYS = {
  themeMode: "ada.theme.mode",
  locale: "ada.locale",
  prefs: "ada.prefs",
  deviceId: "ada.device.id",
  deviceTokenWeb: "ada.device.token", // web only; native uses SecureStore
  analyticsId: "ada.analytics.id",
  outbox: "ada.outbox",
  history: "ada.history",
  queryCache: "ada.rq.v1",
} as const;
