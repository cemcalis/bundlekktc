import type { z } from "zod";
import { readDeviceToken } from "@/lib/device";
import {
  type CatalogPackageDetail,
  CatalogPackageDetailSchema,
  type CatalogPackageList,
  CatalogPackageListSchema,
  type CatalogSearchResult,
  CatalogSearchResultSchema,
  type CatalogSourceList,
  CatalogSourceListSchema,
  type CatalogSuggestions,
  CatalogSuggestionsSchema,
  type FollowPackageResult,
  FollowPackageResultSchema,
  type MyAda,
  MyAdaSchema,
  type OnboardingInput,
  type OnboardingResult,
  OnboardingResultSchema,
} from "@/lib/shared-full";

/** Server-side readers: ISR (revalidate) and a hard timeout; null when the API is down so pages degrade. */
function origin() {
  return (process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "");
}
async function serverGet<S extends z.ZodType>(
  path: string,
  schema: S,
  locale: string,
  revalidate = 300,
): Promise<z.output<S> | null> {
  try {
    const res = await fetch(`${origin()}${path}`, {
      headers: { "accept-language": locale },
      signal: AbortSignal.timeout(4000),
      next: { revalidate, tags: ["catalog"] },
    });
    if (!res.ok) return null;
    return schema.parse(await res.json());
  } catch {
    return null;
  }
}
export const loadSources = (locale: string): Promise<CatalogSourceList | null> =>
  serverGet("/v1/catalog/sources?limit=200", CatalogSourceListSchema, locale);
export const loadPackages = (locale: string): Promise<CatalogPackageList | null> =>
  serverGet("/v1/catalog/packages", CatalogPackageListSchema, locale);
export const loadPackage = (id: string, locale: string): Promise<CatalogPackageDetail | null> =>
  serverGet(`/v1/catalog/packages/${encodeURIComponent(id)}`, CatalogPackageDetailSchema, locale);
export const loadSuggestions = (locale: string): Promise<CatalogSuggestions | null> =>
  serverGet("/v1/catalog/suggestions", CatalogSuggestionsSchema, locale);

/** Browser calls go through the same-origin `/api/v1` rewrite and attach the device token when there is one. */
async function browser<S extends z.ZodType>(
  path: string,
  schema: S,
  init: { method?: string; body?: unknown; auth?: boolean; signal?: AbortSignal } = {},
): Promise<z.output<S>> {
  const headers: Record<string, string> = { accept: "application/json" };
  const token = readDeviceToken();
  if (token && init.auth !== false) headers.authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (typeof document !== "undefined") headers["accept-language"] = document.documentElement.lang || "tr";
  const res = await fetch(`/api${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!res.ok) throw new Error(`catalog ${res.status}`);
  return schema.parse(await res.json());
}
export const searchCatalog = (q: string, signal?: AbortSignal): Promise<CatalogSearchResult> =>
  browser(`/v1/catalog/search?q=${encodeURIComponent(q)}&limit=12`, CatalogSearchResultSchema, {
    auth: false,
    signal,
  });
export const fetchSuggestions = (
  interests: string[],
  district: string | null,
  signal?: AbortSignal,
): Promise<CatalogSuggestions> => {
  const p = new URLSearchParams();
  if (interests.length) p.set("interests", interests.join(","));
  if (district) p.set("district", district);
  return browser(`/v1/catalog/suggestions?${p}`, CatalogSuggestionsSchema, { auth: false, signal });
};
export const followPackage = (id: string): Promise<FollowPackageResult> =>
  browser(`/v1/catalog/packages/${encodeURIComponent(id)}/follow`, FollowPackageResultSchema, {
    method: "POST",
  });
export async function unfollowPackage(id: string): Promise<void> {
  const token = readDeviceToken();
  const res = await fetch(`/api/v1/catalog/packages/${encodeURIComponent(id)}/follow`, {
    method: "DELETE",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`catalog ${res.status}`);
}
export const applyOnboarding = (input: Partial<OnboardingInput>): Promise<OnboardingResult> =>
  browser("/v1/catalog/onboarding", OnboardingResultSchema, {
    method: "POST",
    body: { interests: [], packageIds: [], ...input },
  });
export const fetchMyAda = (signal?: AbortSignal): Promise<MyAda> =>
  browser("/v1/catalog/me", MyAdaSchema, { signal });
