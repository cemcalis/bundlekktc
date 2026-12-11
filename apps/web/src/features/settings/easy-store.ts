"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_EASY,
  type EasyPrefs,
  easyAttrs,
  easyFromCookieHeader,
  normalizeEasy,
  serializeEasyCookie,
} from "./easy-mode";

/** Browser-side store for Kolay mod: the cookie is the truth, `<html data-easy*>` mirrors it for CSS. */
const EVENT = "ada-easy-change";
let cache: EasyPrefs | null = null;

function read(): EasyPrefs {
  if (cache) return cache;
  cache = typeof document === "undefined" ? DEFAULT_EASY : easyFromCookieHeader(document.cookie);
  return cache;
}

function apply(p: EasyPrefs) {
  const el = document.documentElement;
  for (const a of ["data-easy", "data-easy-scale", "data-easy-contrast", "data-easy-read"])
    el.removeAttribute(a);
  for (const [k, v] of Object.entries(easyAttrs(p))) el.setAttribute(k, v);
}

export function setEasy(patch: Partial<EasyPrefs>): EasyPrefs {
  const next = normalizeEasy({ ...read(), ...patch });
  cache = next;
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: the cookie is the one source of truth read by the pre-paint script (same pattern as the theme cookie)
    document.cookie = serializeEasyCookie(next);
  } catch {
    /* cookies blocked: the mode still applies for this page view */
  }
  apply(next);
  window.dispatchEvent(new Event(EVENT));
  return next;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Current Kolay mod preferences (server render and first client render are "off", then the cookie applies). */
export function useEasy(): EasyPrefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_EASY);
}
