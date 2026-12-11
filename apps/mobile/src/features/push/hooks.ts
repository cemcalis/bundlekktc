import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useCallback } from "react";
import { Platform } from "react-native";
import { useDeviceState } from "@/data";
import { readJson, writeJson } from "@/lib/storage";
import { type InboxPage, type PushSettings, type PushSettingsPatch, pushApi } from "./client";
import { isExpoGo, pushSupported } from "./push";

const SETTINGS_CACHE = "ada.f.push.settings.v2";
export const pushKeys = {
  settings: () => ["push", "settings"] as const,
  inbox: () => ["push", "inbox"] as const,
  unread: () => ["push", "unread"] as const,
};

export const DEFAULT_SETTINGS: PushSettings = {
  breaking: false,
  important: false,
  digest: false,
  districtAlerts: false,
  sound: true,
  topics: [],
  districts: [],
  maxPerDay: 6,
  quietHours: { enabled: true, from: "23:00", to: "07:00" },
};

/** Home-screen badge = unread inbox items (iOS app icon, Android launchers that support it). */
export async function syncBadge(unread: number): Promise<void> {
  if (!pushSupported || isExpoGo || Platform.OS === "web") return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, unread));
  } catch {
    /* no permission: no badge */
  }
}

/** Server settings with a local mirror: the screen works (and shows the last values) offline. */
export function usePushSettings() {
  const { hasDevice } = useDeviceState();
  return useQuery({
    queryKey: pushKeys.settings(),
    enabled: hasDevice,
    staleTime: 60_000,
    placeholderData: DEFAULT_SETTINGS,
    queryFn: async () => {
      try {
        const s = await pushApi.settings();
        await writeJson(SETTINGS_CACHE, s);
        return s;
      } catch (e) {
        const cached = await readJson<PushSettings | null>(SETTINGS_CACHE, null);
        if (cached) return { ...DEFAULT_SETTINGS, ...cached };
        throw e;
      }
    },
  });
}

/** Optimistic partial update: the switch moves instantly, a failure rolls it back. */
export function useUpdatePushSettings(onError?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: PushSettingsPatch) => pushApi.updateSettings(patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: pushKeys.settings() });
      const prev = qc.getQueryData<PushSettings>(pushKeys.settings());
      const base = prev ?? DEFAULT_SETTINGS;
      qc.setQueryData<PushSettings>(pushKeys.settings(), {
        ...base,
        ...patch,
        quietHours: { ...base.quietHours, ...patch.quietHours },
      } as PushSettings);
      return { prev };
    },
    onError: (_e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(pushKeys.settings(), ctx.prev);
      onError?.();
    },
    onSuccess: (s) => {
      qc.setQueryData(pushKeys.settings(), s);
      void writeJson(SETTINGS_CACHE, s);
    },
  });
}

export function useUnreadCount() {
  const { hasDevice } = useDeviceState();
  return useQuery({
    queryKey: pushKeys.unread(),
    enabled: hasDevice && pushSupported,
    staleTime: 30_000,
    queryFn: async () => {
      const { unread } = await pushApi.unread();
      void syncBadge(unread);
      return unread;
    },
  });
}

export function useInbox() {
  const { hasDevice } = useDeviceState();
  return useInfiniteQuery({
    queryKey: pushKeys.inbox(),
    enabled: hasDevice,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => pushApi.inbox(pageParam),
    getNextPageParam: (last: InboxPage) => last.nextCursor ?? undefined,
    staleTime: 15_000,
  });
}

/** Mark one / all read, delete one / all: keeps the unread badge and cached pages consistent. */
export function useInboxActions() {
  const qc = useQueryClient();
  const refresh = useCallback(
    (unread: number) => {
      qc.setQueryData(pushKeys.unread(), unread);
      void syncBadge(unread);
      void qc.invalidateQueries({ queryKey: pushKeys.inbox() });
    },
    [qc],
  );
  return {
    markRead: useMutation({
      mutationFn: (id?: string) => pushApi.markRead(id),
      onSuccess: (r) => refresh(r.unread),
    }),
    remove: useMutation({
      mutationFn: (id?: string) => pushApi.deleteInbox(id),
      onSuccess: (r) => refresh(r.unread),
    }),
  };
}
