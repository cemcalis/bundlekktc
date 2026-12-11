import { type ApiClient, createApiClient } from "@ada/shared";
import { notFound } from "next/navigation";
import { classifyApiError } from "./errors";

/**
 * Server-side API access (server components, route handlers, generateMetadata).
 * `ADA_API_URL` is the API origin (default http://127.0.0.1:4000, same value as the build-time rewrite).
 */
export function apiOrigin(): string {
  return (process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "");
}

export interface ServerApiOptions {
  /** ISR window in seconds, see REVALIDATE in ./cache. `false` = no data-cache (always fresh). */
  revalidate?: number | false;
  /** Fetch cache tags for on-demand revalidation (see `tags`). */
  tags?: string[];
  /** Sent as Accept-Language so the API localizes labels. */
  locale?: string;
  /** Hard timeout for the whole call in ms (default 4000): a dead API must not hang a render. */
  timeoutMs?: number;
}

export function serverApi(opts: ServerApiOptions = {}): ApiClient {
  const { revalidate = 60, tags = [], locale, timeoutMs = 4000 } = opts;
  const timedFetch: typeof fetch = (input, init) => {
    const signal = init?.signal ?? AbortSignal.timeout(timeoutMs);
    return fetch(input, { ...init, signal });
  };
  return createApiClient({
    baseUrl: apiOrigin(),
    fetch: timedFetch,
    getLocale: locale ? () => locale : undefined,
    fetchInit: {
      next: { ...(revalidate === false ? {} : { revalidate }), tags },
      ...(revalidate === false ? { cache: "no-store" } : {}),
    },
  });
}

/** Run an API call for a page that cannot render without it: unknown -> notFound(), gone -> 404 + noindex. */
export async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    const kind = classifyApiError(e);
    if (kind === "not_found" || kind === "gone") notFound();
    throw e;
  }
}
