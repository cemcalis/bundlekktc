import { ApiError } from "@ada/shared";

export type ApiFailureKind = "not_found" | "gone" | "down" | "rate_limited" | "invalid" | "other";

/** Map any thrown value from the typed client to a small set of UI-relevant kinds. */
export function classifyApiError(e: unknown): ApiFailureKind {
  if (!(e instanceof ApiError)) return "other";
  if (e.status === 404 || e.code === "not_found") return "not_found";
  if (e.status === 410 || e.code === "gone") return "gone";
  if (e.status === 429 || e.code === "rate_limited") return "rate_limited";
  if (e.code === "network_error" || e.status === 0 || e.status >= 500) return "down";
  if (e.code === "invalid_response") return "invalid";
  return "other";
}

/** Server-side result wrapper: lets a page render a designed "API down" state instead of crashing. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; kind: ApiFailureKind; error: unknown };

export async function settle<T>(promise: Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await promise };
  } catch (error) {
    return { ok: false, kind: classifyApiError(error), error };
  }
}
