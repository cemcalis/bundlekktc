import { ApiError, getApiLocale } from "@/data/api";
import { tokenStore } from "@/data/token-store";
import { API_URL } from "@/lib/env";

/** Device-side push endpoints (`/v1/push/*`): settings, inbox, pairing. Same bearer + timeout rules as `api`. */
export interface PushSettings {
  breaking: boolean;
  important: boolean;
  digest: boolean;
  districtAlerts: boolean;
  sound: boolean;
  topics: string[];
  districts: string[];
  maxPerDay: number;
  quietHours: { enabled: boolean; from: string; to: string };
}
export type PushSettingsPatch = Partial<Omit<PushSettings, "quietHours">> & {
  quietHours?: Partial<PushSettings["quietHours"]>;
};
export interface InboxItem {
  id: string;
  tier: string;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  shortId: string | null;
  createdAt: string;
  readAt: string | null;
  pushed: boolean;
  suppressed: string | null;
}
export interface InboxPage {
  items: InboxItem[];
  unread: number;
  nextCursor: string | null;
}

const TIMEOUT_MS = 12_000;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await tokenStore.get();
  if (!token) throw new ApiError({ status: 401, code: "no_device_token", message: "No device yet" });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}/v1/push${path}`, {
      method,
      signal: ctl.signal,
      headers: {
        authorization: `Bearer ${token}`,
        "accept-language": getApiLocale(),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    if (!res.ok) {
      throw new ApiError({
        status: res.status,
        code:
          res.status === 401
            ? "unauthorized"
            : res.status === 404
              ? "not_found"
              : res.status === 429
                ? "rate_limited"
                : "internal_error",
        message: json?.error?.message ?? "Request failed",
      });
    }
    return json as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError({ status: 0, code: "network_error", message: "Network error" });
  } finally {
    clearTimeout(timer);
  }
}

export const pushApi = {
  settings: () => call<PushSettings>("GET", "/settings"),
  updateSettings: (patch: PushSettingsPatch) => call<PushSettings>("PUT", "/settings", patch),
  inbox: (cursor?: string) =>
    call<InboxPage>("GET", `/inbox?limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  unread: () => call<{ unread: number }>("GET", "/inbox/unread"),
  markRead: (id?: string) => call<{ unread: number }>("POST", "/inbox/read", id ? { id } : {}),
  deleteInbox: (id?: string) =>
    call<{ unread: number }>("DELETE", `/inbox${id ? `?id=${encodeURIComponent(id)}` : ""}`),
  /** Open beacon: the unguessable token from the push payload proves the tap (delivery -> open rate in Push Studio). */
  opened: async (token: string): Promise<void> => {
    await fetch(`${API_URL}/v1/push/opened`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => undefined);
  },
  pair: (code: string) => call<{ ok: true; label: string }>("POST", "/pair", { code }),
};
