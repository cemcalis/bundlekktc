import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api, ensureDevice } from "@/data";
import { FKEYS } from "@/features/common/keys";
import { emitGrowth } from "@/features/growth/store";
import { PLATFORM } from "@/lib/env";
import { readJson, writeJson } from "@/lib/storage";

export type PushResult = "enabled" | "denied" | "expo-go" | "unsupported" | "failed";

/** Remote push is not available inside Expo Go (SDK 53+): the build must be a development/preview build. */
export const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient || Constants.appOwnership === "expo";
export const pushSupported = Platform.OS !== "web";

/** One Android channel per priority tier (the server sends `channelId = tier`): people can tune each in system settings. */
export const CHANNELS = [
  {
    id: "breaking",
    importance: Notifications.AndroidImportance.HIGH,
    nameKey: "push.ch.breaking",
    vibrate: true,
  },
  {
    id: "important",
    importance: Notifications.AndroidImportance.DEFAULT,
    nameKey: "push.ch.important",
    vibrate: true,
  },
  {
    id: "digest",
    importance: Notifications.AndroidImportance.LOW,
    nameKey: "push.ch.digest",
    vibrate: false,
  },
  {
    id: "default",
    importance: Notifications.AndroidImportance.DEFAULT,
    nameKey: "push.ch.default",
    vibrate: false,
  },
] as const;

export async function ensureChannels(label: (key: string) => string): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    for (const c of CHANNELS) {
      await Notifications.setNotificationChannelAsync(c.id, {
        name: label(c.nameKey),
        importance: c.importance,
        ...(c.vibrate ? { vibrationPattern: [0, 200, 120, 200] } : {}),
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        showBadge: true,
      });
    }
  } catch {
    /* Expo Go and some emulators reject channel creation: pushes are simply unavailable there */
  }
}

/** Action buttons on story pushes (server sends `categoryId: "story"`). Kaydet works in the background; Paylaş opens the app. */
export const STORY_CATEGORY = "story";
export const ACTION_SAVE = "save";
export const ACTION_SHARE = "share";
export async function ensureCategories(label: (key: string) => string): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.setNotificationCategoryAsync(STORY_CATEGORY, [
      {
        identifier: ACTION_SAVE,
        buttonTitle: label("push.cat.save"),
        options: { opensAppToForeground: false },
      },
      {
        identifier: ACTION_SHARE,
        buttonTitle: label("push.cat.share"),
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    /* categories are an enhancement */
  }
}

export async function pushPermission(): Promise<"granted" | "denied" | "undetermined"> {
  if (!pushSupported) return "denied";
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? "granted" : p.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "denied";
  }
}

/**
 * Opt-in flow: only called after the user chose to enable notifications (value shown first).
 * Creates the device lazily, then registers the Expo push token with the API.
 */
export async function enablePush(label: (key: string) => string): Promise<PushResult> {
  if (!pushSupported) return "unsupported";
  if (isExpoGo) return "expo-go";
  try {
    await ensureChannels(label);
    await ensureCategories(label);
    let status = (await Notifications.getPermissionsAsync()).status;
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    await writeJson(FKEYS.pushAsked, true);
    if (status !== "granted") return "denied";
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    // The token request can hang (no network to the Expo service, simulator): never leave the button spinning.
    const token = (
      await Promise.race([
        Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("push token timeout")), 10_000)),
      ])
    ).data;
    await ensureDevice();
    await api.devices.setPushToken({ kind: "expo", token, platform: PLATFORM === "ios" ? "ios" : "android" });
    await writeJson(FKEYS.pushToken, token);
    emitGrowth("push");
    return "enabled";
  } catch {
    return "failed";
  }
}

export async function disablePush(): Promise<void> {
  try {
    await api.devices.removePushToken();
  } catch {
    /* offline: the server drops dead tokens */
  }
  await writeJson(FKEYS.pushToken, null);
}

export const hasPushToken = async () => !!(await readJson<string | null>(FKEYS.pushToken, null));

export { mapSitePath, routeForPayload } from "./route";
