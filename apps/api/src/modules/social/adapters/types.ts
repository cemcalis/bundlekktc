import type { SocialDeps } from "../types";

export interface PublishPayload {
  postId: string;
  channel: "instagram" | "facebook" | "whatsapp";
  format: string;
  caption: string;
  /** Public image URLs (JPEG for Instagram). */
  mediaUrls: string[];
  /** Tracked short link URL (Facebook link posts, WhatsApp). */
  linkUrl: string | null;
  aiGenerated: boolean;
  /** ISO time for provider-side scheduling (Facebook only), else immediate. */
  scheduledFor?: string | null;
}
export interface PublishResult {
  ok: boolean;
  externalId?: string;
  error?: string;
  /** Rate limit or transient: leave the post queued. */
  retryable?: boolean;
}
export interface Adapter {
  channel: PublishPayload["channel"];
  /** True when every credential this adapter needs is present. */
  configured(deps: SocialDeps): boolean;
  publish(deps: SocialDeps, p: PublishPayload): Promise<PublishResult>;
}

export const graphBase = (): string =>
  `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v27.0"}`;

/** Minimal Graph call with Bearer auth (token never goes into the URL or logs). */
export async function graph<T = Record<string, unknown>>(
  deps: SocialDeps,
  method: "GET" | "POST",
  path: string,
  token: string,
  body?: Record<string, unknown>,
): Promise<{
  ok: boolean;
  status: number;
  data: T & { error?: { message?: string; code?: number; error_subcode?: number } };
}> {
  const f = deps.fetch ?? fetch;
  const res = await f(`${graphBase()}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let data: unknown = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data: data as never };
}

export const errText = (d: { error?: { message?: string; code?: number } }, fallback: string): string =>
  d.error ? `${d.error.code ?? ""} ${d.error.message ?? fallback}`.trim() : fallback;
