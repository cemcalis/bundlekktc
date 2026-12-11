"use client";

import { type QueryKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CSRF_HEADER } from "@/lib/admin/csrf-header";

/** Browser-side admin API client: talks to `/admin/api/*` (same origin, signed cookie + CSRF header). */
export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

let csrfToken = "";
export const setCsrfToken = (t: string) => {
  csrfToken = t;
};

export async function adminFetch<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (method !== "GET") headers[CSRF_HEADER] = csrfToken;
  if (body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`/admin/api/${path.replace(/^\//, "")}`, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new AdminApiError(0, "network", "Ağ hatası / Network error");
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.assign(`/admin/login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  if (!res.ok) {
    const e = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new AdminApiError(res.status, e?.code ?? "error", e?.message ?? `HTTP ${res.status}`, e?.details);
  }
  return json as T;
}

export const adminGet = <T = unknown>(path: string) => adminFetch<T>("GET", path);

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}

export function useAdminQuery<T>(
  key: QueryKey,
  path: string,
  opts: { refetchMs?: number; enabled?: boolean } = {},
) {
  return useQuery<T, AdminApiError>({
    queryKey: ["admin", ...key],
    queryFn: () => adminGet<T>(path),
    refetchInterval: opts.refetchMs ?? false,
    enabled: opts.enabled ?? true,
    staleTime: 10_000,
  });
}

/** Mutation helper: runs the call, invalidates the given key prefixes, reports through `onDone`/`onFail`. */
export function useAdminMutation<V, R = unknown>(
  fn: (v: V) => Promise<R>,
  opts: {
    invalidate?: QueryKey[];
    onDone?: (r: R, v: V) => void;
    onFail?: (e: AdminApiError) => void;
  } = {},
) {
  const qc = useQueryClient();
  return useMutation<R, AdminApiError, V>({
    mutationFn: fn,
    onSuccess: (r, v) => {
      for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: ["admin", ...k] });
      opts.onDone?.(r, v);
    },
    onError: (e) => opts.onFail?.(e),
  });
}
