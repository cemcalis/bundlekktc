import {
  CatalogPackageDetailSchema,
  CatalogPackageListSchema,
  CatalogSearchResultSchema,
  CatalogSourceListSchema,
  CatalogSuggestionsSchema,
  FollowPackageResultSchema,
  MyAdaSchema,
  type OnboardingInput,
  OnboardingResultSchema,
} from "@ada/shared";
import { ApiError, ensureDevice } from "@/data";
import { getApiLocale } from "@/data/api";
import { tokenStore } from "@/data/token-store";
import { API_URL } from "@/lib/env";

type Parser<T> = { safeParse: (x: unknown) => { success: true; data: T } | { success: false } };

async function call<T>(
  path: string,
  schema: Parser<T>,
  o: { method?: string; body?: unknown; auth?: "optional" | "required"; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json", "accept-language": getApiLocale() };
  if (o.auth) {
    if (o.auth === "required") await ensureDevice();
    const token = await tokenStore.get();
    if (token) headers.authorization = `Bearer ${token}`;
  }
  if (o.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${API_URL.replace(/\/+$/, "")}/v1/catalog${path}`, {
      method: o.method ?? "GET",
      headers,
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
      signal: o.signal,
    });
  } catch {
    throw new ApiError({ status: 0, code: "network_error", message: "network error" });
  }
  if (!res.ok)
    throw new ApiError({
      status: res.status,
      code: res.status === 404 ? "not_found" : "internal_error",
      message: `catalog ${res.status}`,
    });
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success)
    throw new ApiError({ status: 502, code: "invalid_response", message: "catalog response drifted" });
  return parsed.data;
}

const seg = encodeURIComponent;

/** Catalog endpoints (the shared ApiClient has no catalog methods yet, see docs/REQUESTS.md). */
export const catalogApi = {
  sources: (q: { q?: string; category?: string; sort?: string; limit?: number }, signal?: AbortSignal) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
    return call(`/sources?${p}`, CatalogSourceListSchema, { signal });
  },
  packages: (signal?: AbortSignal) =>
    call("/packages", CatalogPackageListSchema, { signal, auth: "optional" }),
  package: (id: string, signal?: AbortSignal) =>
    call(`/packages/${seg(id)}`, CatalogPackageDetailSchema, { signal, auth: "optional" }),
  search: (q: string, signal?: AbortSignal) =>
    call(`/search?q=${seg(q)}&limit=12`, CatalogSearchResultSchema, { signal }),
  suggestions: (q: { region?: string; district?: string; interests?: string[] }, signal?: AbortSignal) => {
    const p = new URLSearchParams({ region: q.region ?? "kktc" });
    if (q.district) p.set("district", q.district);
    if (q.interests?.length) p.set("interests", q.interests.join(","));
    return call(`/suggestions?${p}`, CatalogSuggestionsSchema, { signal });
  },
  me: (signal?: AbortSignal) => call("/me", MyAdaSchema, { signal, auth: "required" }),
  followPackage: (id: string) =>
    call(`/packages/${seg(id)}/follow`, FollowPackageResultSchema, { method: "POST", auth: "required" }),
  unfollowPackage: (id: string) =>
    call(`/packages/${seg(id)}/follow`, FollowPackageResultSchema.partial(), {
      method: "DELETE",
      auth: "required",
    }),
  onboarding: (b: OnboardingInput) =>
    call("/onboarding", OnboardingResultSchema, { method: "POST", body: b, auth: "required" }),
};
