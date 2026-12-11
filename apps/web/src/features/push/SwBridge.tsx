"use client";

import { useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useProfile } from "../profile/ProfileProvider";

const REFRESH_EVERY_MS = 5 * 60_000;

function worker(): ServiceWorker | null {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator
    ? navigator.serviceWorker.controller
    : null;
}
const post = (msg: unknown) => worker()?.postMessage(msg);

/**
 * Glue between the page and the service worker:
 *  - offline banner (navigator.onLine) while cached content stays usable
 *  - background refresh of the feed when the tab becomes visible or the connection returns
 *  - saved stories are handed to the worker so they open offline
 * Renders only the banner; a no-op where there is no service worker (dev, unsupported browsers).
 */
export function SwBridge() {
  const t = useTranslations("Parity.offline");
  const qc = useQueryClient();
  const profile = useProfile();
  const [offline, setOffline] = useState(false);
  const lastRefresh = useRef(0);
  const sent = useRef("");

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    const refresh = (force = false) => {
      if (!navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastRefresh.current < REFRESH_EVERY_MS) return;
      lastRefresh.current = now;
      post({ type: "refresh-feed" });
    };
    const onVisible = () => document.visibilityState === "visible" && refresh();
    const onOnline = () => {
      sync();
      refresh(true);
    };
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === "feed-refreshed")
        void qc.invalidateQueries({ queryKey: ["stories"] });
    };
    sync();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", sync);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    // periodic background sync where the browser grants it (installed PWAs on Chromium)
    void navigator.serviceWorker?.ready
      .then(async (reg) => {
        const ps = (
          reg as ServiceWorkerRegistration & {
            periodicSync?: { register(tag: string, o: { minInterval: number }): Promise<void> };
          }
        ).periodicSync;
        await ps?.register("ada-refresh", { minInterval: 3 * 3_600_000 });
      })
      .catch(() => undefined);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", sync);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [qc]);

  // keep saved stories available offline
  useEffect(() => {
    if (!profile.ready) return;
    const urls = profile.bookmarks.flatMap((b) =>
      b.subject === "story" ? [`/api/v1/stories/${b.shortId}`, b.path] : [b.path],
    );
    const sig = urls.join("|");
    if (sig === sent.current || urls.length === 0) return;
    sent.current = sig;
    post({ type: "cache-saved", urls });
  }, [profile.ready, profile.bookmarks]);

  if (!offline) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="ada-t-label-sm fixed inset-x-0 bottom-0 max-md:bottom-[var(--ada-tabbar-h,0px)] z-[65] flex items-center justify-center gap-2 border-t border-border bg-warning-soft px-4 py-2 text-warning pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <WifiOff aria-hidden className="size-4 shrink-0" />
      {t("banner")}
    </div>
  );
}
