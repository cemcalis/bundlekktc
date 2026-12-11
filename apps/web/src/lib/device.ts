"use client";

import { type ApiClient, createApiClient } from "@ada/shared";

/**
 * Device token storage. The lazy device profile is created only on the first follow / save / push
 * opt-in (ARCHITECTURE §9); until then nothing is stored and no request carries a token.
 */
const KEY = "ada-device-token";
let memToken: string | null = null;

export function readDeviceToken(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memToken;
  } catch {
    return memToken;
  }
}
export function writeDeviceToken(token: string | null) {
  memToken = token;
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the in-memory token lasts for this tab */
  }
}

let api: ApiClient | undefined;
/** Browser client that attaches the device token (same-origin `/api/v1` rewrite). */
export function deviceApi(): ApiClient {
  api ??= createApiClient({
    baseUrl: "",
    prefix: "/api",
    getDeviceToken: readDeviceToken,
    getLocale: () =>
      typeof document === "undefined" ? undefined : document.documentElement.lang || undefined,
  });
  return api;
}
