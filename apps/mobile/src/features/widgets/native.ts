import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { Platform } from "react-native";
import {
  appGroupFor,
  IOS_KEYS,
  type PinKind,
  snapshotUrl,
  validSnapshot,
  type WidgetConfigInput,
  type WidgetStatus,
  widgetConfig,
} from "./config";

/** Android: modules/ada-widgets (Kotlin). Absent in Expo Go, on web and on iOS. */
interface AdaWidgetsNative {
  configure(
    apiUrl: string | null,
    lang: string | null,
    district: string | null,
    hubNotification: boolean | null,
  ): void;
  refreshNow(): void;
  isPinSupported(): boolean;
  requestPin(kind: PinKind): boolean;
  getStatus(): WidgetStatus;
}
const android =
  Platform.OS === "android" ? requireOptionalNativeModule<AdaWidgetsNative>("AdaWidgets") : null;

type Storage = { set(key: string, value: string): void };
let iosStorage: Storage | null | undefined;
function ios(): { storage: Storage; reload: () => void } | null {
  if (Platform.OS !== "ios") return null;
  try {
    if (iosStorage === undefined) {
      // lazy: the native module exists only in dev/production builds that include the widget target
      const { ExtensionStorage } = require("@bacons/apple-targets") as typeof import("@bacons/apple-targets");
      const bundleId = Constants.expoConfig?.ios?.bundleIdentifier;
      iosStorage = bundleId ? new ExtensionStorage(appGroupFor(bundleId)) : null;
    }
    if (!iosStorage) return null;
    const { ExtensionStorage } = require("@bacons/apple-targets") as typeof import("@bacons/apple-targets");
    return { storage: iosStorage, reload: () => ExtensionStorage.reloadWidget() };
  } catch {
    iosStorage = null;
    return null;
  }
}

export const widgetsAvailable = (): boolean =>
  Platform.OS === "android" ? android !== null : Platform.OS === "ios" && ios() !== null;

/** Push settings to the widgets and refresh them. Never throws (widgets are a bonus surface). */
export async function syncWidgets(
  input: WidgetConfigInput,
  opts: { hubNotification?: boolean } = {},
): Promise<void> {
  try {
    const cfg = widgetConfig(input);
    if (android) {
      android.configure(cfg.apiUrl, cfg.lang, cfg.district, opts.hubNotification ?? null);
      return;
    }
    const i = ios();
    if (!i) return;
    i.storage.set(IOS_KEYS.config, JSON.stringify(cfg));
    // fallback copy for when the widget cannot reach the API itself (offline at refresh time)
    try {
      const res = await fetch(snapshotUrl(cfg.apiUrl, cfg.lang, input.district));
      const text = res.ok ? await res.text() : "";
      if (validSnapshot(text)) i.storage.set(IOS_KEYS.snapshot, text);
    } catch {
      /* offline: keep the previous snapshot */
    }
    i.reload();
  } catch {
    /* ignore */
  }
}

export function pinSupported(): boolean {
  try {
    return android?.isPinSupported() ?? false;
  } catch {
    return false;
  }
}

export function requestPin(kind: PinKind): boolean {
  try {
    return android?.requestPin(kind) ?? false;
  } catch {
    return false;
  }
}

export function widgetStatus(): WidgetStatus | null {
  try {
    return android?.getStatus() ?? null;
  } catch {
    return null;
  }
}
