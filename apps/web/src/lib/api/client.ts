"use client";

import { type ApiClient, createApiClient } from "@ada/shared";

let instance: ApiClient | undefined;

/** Browser client through the same-origin `/api/v1` rewrite (no CORS, no API origin in the bundle). */
export function getBrowserApi(): ApiClient {
  instance ??= createApiClient({
    baseUrl: "",
    prefix: "/api",
    getLocale: () =>
      typeof document === "undefined" ? undefined : document.documentElement.lang || undefined,
  });
  return instance;
}
