import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, Platform, Share } from "react-native";
import { api, ensureDevice, track } from "@/data";
import { useT } from "@/features/strings";
import { SITE_URL } from "@/lib/env";
import { pushApi } from "./client";
import { pushKeys, syncBadge } from "./hooks";
import {
  ACTION_SAVE,
  ACTION_SHARE,
  ensureCategories,
  ensureChannels,
  isExpoGo,
  pushSupported,
  routeForPayload,
} from "./push";

if (pushSupported && !isExpoGo) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
}

type Data = Record<string, unknown> | undefined;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * Foreground handling, tap-through deep links (also from a cold start), notification actions (Kaydet / Paylaş),
 * Android channels, open beacon + inbox read marker and the unread badge.
 */
export function PushBridge() {
  const router = useRouter();
  const t = useT();
  const qc = useQueryClient();
  useEffect(() => {
    if (!pushSupported || isExpoGo) return;
    const label = (k: string) => t(k as never);
    void ensureChannels(label);
    void ensureCategories(label);

    const refreshUnread = () => {
      void pushApi
        .unread()
        .then((r) => {
          qc.setQueryData(pushKeys.unread(), r.unread);
          void syncBadge(r.unread);
          void qc.invalidateQueries({ queryKey: pushKeys.inbox() });
        })
        .catch(() => undefined);
    };

    const handle = async (action: string, data: Data) => {
      const ot = str(data?.ot);
      if (ot) void pushApi.opened(ot);
      const inboxId = str(data?.inboxId);
      if (inboxId)
        void pushApi
          .markRead(inboxId)
          .then((r) => syncBadge(r.unread))
          .catch(() => undefined);
      const shortId = str(data?.shortId);
      if (action === ACTION_SAVE && shortId) {
        try {
          await ensureDevice();
          await api.devices.addBookmark({ subject: "story", shortId });
          track("bookmark_add", { via: "push" });
        } catch {
          /* offline: the user can save from the story page */
        }
        return;
      }
      const route = routeForPayload(data);
      if (route) {
        track("push_open", { kind: str(data?.type) ?? "" });
        router.push(route as never);
      }
      if (action === ACTION_SHARE && shortId) {
        void Share.share({ message: `${SITE_URL}/haber/${shortId}` }).catch(() => undefined);
      }
    };

    const last = Platform.OS === "web" ? null : Notifications.getLastNotificationResponse();
    if (last) void handle(last.actionIdentifier, last.notification.request.content.data as Data);
    const resp = Notifications.addNotificationResponseReceivedListener(
      (r) => void handle(r.actionIdentifier, r.notification.request.content.data as Data),
    );
    const recv = Notifications.addNotificationReceivedListener(refreshUnread);
    const app = AppState.addEventListener("change", (s) => s === "active" && refreshUnread());
    refreshUnread();
    return () => {
      resp.remove();
      recv.remove();
      app.remove();
    };
  }, [router, t, qc]);
  return null;
}
