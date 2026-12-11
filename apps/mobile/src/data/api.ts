import { type ApiClient, ApiError, createApiClient } from "@ada/shared";
import { API_URL } from "@/lib/env";
import { tokenStore } from "./token-store";

/** Locale sent as Accept-Language; kept in sync by <ApiLocaleSync/> (components/providers). */
let apiLocale = "tr";
export const setApiLocale = (l: string) => {
  apiLocale = l;
};
export const getApiLocale = () => apiLocale;

const TIMEOUT_MS = 15_000;

const timeoutFetch: typeof fetch = (input, init) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  init?.signal?.addEventListener("abort", () => ctl.abort());
  return fetch(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
};

/** Set by device.ts: the server no longer knows our token (keychain survives reinstall, DB reset): register again. */
let onUnauthorized: ((stale: string) => Promise<string>) | null = null;
export const setUnauthorizedHandler = (fn: (stale: string) => Promise<string>) => {
  onUnauthorized = fn;
};

const authFetch: typeof fetch = async (input, init) => {
  const res = await timeoutFetch(input, init);
  const headers = init?.headers as Record<string, string> | undefined;
  const sent = headers?.authorization;
  if (res.status !== 401 || !sent || !onUnauthorized) return res;
  try {
    const token = await onUnauthorized(sent.replace(/^Bearer /, ""));
    return await timeoutFetch(input, { ...init, headers: { ...headers, authorization: `Bearer ${token}` } });
  } catch {
    return res;
  }
};

export const api: ApiClient = createApiClient({
  baseUrl: API_URL,
  fetch: authFetch,
  getDeviceToken: () => tokenStore.get(),
  getLocale: () => apiLocale,
});

export const isNetworkError = (e: unknown): boolean => e instanceof ApiError && e.status === 0;
/** 4xx other than 408/429 will never succeed on retry. */
export const isPermanentError = (e: unknown): boolean =>
  e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
export { ApiError };
