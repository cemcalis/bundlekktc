"use client";

import { useSyncExternalStore } from "react";

/** Browser facts the prompts engine needs (install state, iOS Safari, phone browser, captured install prompt). */
export interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
let deferred: InstallEvent | null = null;
let installed = false;
const subs = new Set<() => void>();
const bump = () => {
  for (const f of subs) f();
};

let started = false;
/** Captures `beforeinstallprompt` (Chromium on Android and desktop) so a prompt can be shown at a good moment. */
export function startEnv() {
  if (started || typeof window === "undefined") return;
  started = true;
  installed =
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    bump();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    bump();
  });
}

export interface WebEnv {
  standalone: boolean;
  canInstall: boolean;
  iosSafari: boolean;
  mobileBrowser: boolean;
}
const SERVER: WebEnv = { standalone: false, canInstall: false, iosSafari: false, mobileBrowser: false };
let snap: WebEnv = SERVER;
function read(): WebEnv {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const next: WebEnv = {
    standalone: installed,
    canInstall: !!deferred,
    iosSafari: ios && !installed && !/FxiOS|GSA\//.test(ua),
    mobileBrowser: /android|iphone|ipad|ipod/i.test(ua) || ios,
  };
  if (
    next.standalone === snap.standalone &&
    next.canInstall === snap.canInstall &&
    next.iosSafari === snap.iosSafari &&
    next.mobileBrowser === snap.mobileBrowser
  )
    return snap;
  snap = next;
  return snap;
}
export function useWebEnv(): WebEnv {
  return useSyncExternalStore(
    (cb) => {
      startEnv();
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => (typeof window === "undefined" ? SERVER : read()),
    () => SERVER,
  );
}

export const appDownloadUrl = (): string | undefined => process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || undefined;

/** Fires the captured native install prompt; resolves to the user's choice. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  const e = deferred;
  deferred = null;
  bump();
  await e.prompt();
  return (await e.userChoice).outcome;
}
