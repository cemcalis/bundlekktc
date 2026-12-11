import { z } from "zod";
import { ArticleDetailSchema } from "../contract/article";
import { type AskRequest, AskResponseSchema } from "../contract/ask";
import type { Page } from "../contract/common";
import { ConfigResponseSchema } from "../contract/config";
import { DigestSchema } from "../contract/digest";
import { AuthorDetailSchema, AuthorListSchema, LikeStateSchema, TranslationSchema } from "../contract/engage";
import { EventAckSchema, type EventBatch } from "../contract/events";
import {
  ArticleListingSchema,
  type FeedScopeQuery,
  HomeFeedSchema,
  type HomeQuery,
  SourceListSchema,
  StoryListingSchema,
  TopicListSchema,
} from "../contract/feed";
import {
  CorrectionListSchema,
  ReportAckSchema,
  type ReportCreate,
  TakedownAckSchema,
  type TakedownCreate,
} from "../contract/moderation";
import {
  BookmarkSchema,
  type DeviceCreate,
  DeviceCreatedSchema,
  DeviceExportSchema,
  FollowSchema,
  HistoryEntrySchema,
  MuteSchema,
  type Prefs,
  PrefsSchema,
  ProfileSchema,
  type PushTokenInput,
} from "../contract/profile";
import { type SearchQuery, SearchResponseSchema, SuggestResponseSchema } from "../contract/search";
import {
  EmergencySchema,
  FxSchema,
  FxWideSchema,
  GoldSchema,
  HolidaysSchema,
  OutagesSchema,
  PharmaciesSchema,
  PrayerSchema,
  WeatherSchema,
} from "../contract/services";
import { PublicSourceSchema } from "../contract/source";
import { StoryDetailSchema } from "../contract/story";
import { ApiError } from "./errors";

export interface ApiClientOptions {
  /** e.g. "https://api.adahaber.example" or "" for same-origin `/api` rewrites (then pass prefix "/api"). */
  baseUrl: string;
  /** Path prefix inserted before `/v1` (web uses "/api"; default ""). */
  prefix?: string;
  fetch?: typeof fetch;
  getDeviceToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** Sent as Accept-Language. */
  getLocale?: () => string | undefined;
  /** Extra headers (e.g. Next server: forwarded cache hints). */
  headers?: Record<string, string>;
  /** Passed through to fetch (Next `{ next: { revalidate } }`). */
  fetchInit?: Record<string, unknown>;
}

type Query = Record<string, string | number | boolean | undefined | null>;
type Auth = "none" | "optional" | "required";

interface Call<S extends z.ZodType> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  schema: S | null;
  query?: Query;
  body?: unknown;
  auth?: Auth;
  signal?: AbortSignal;
}

export type Signal = { signal?: AbortSignal };
const seg = (s: string) => encodeURIComponent(s);

/**
 * Typed, schema-validating API client. Works in Node, Next server components and React Native
 * (only needs `fetch`). Every response is parsed with the contract schema: a drift between API and
 * client fails loudly as `ApiError{code:"invalid_response"}`.
 */
export function createApiClient(opts: ApiClientOptions) {
  const f = opts.fetch ?? globalThis.fetch;
  const base = opts.baseUrl.replace(/\/+$/, "") + (opts.prefix ?? "");

  async function call<S extends z.ZodType>(c: Call<S>): Promise<S extends z.ZodType ? z.output<S> : never> {
    const url = new URL(
      `${base}/v1${c.path}`,
      base.startsWith("http") ? undefined : "http://placeholder.invalid",
    );
    for (const [k, v] of Object.entries(c.query ?? {}))
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { accept: "application/json", ...(opts.headers ?? {}) };
    const locale = opts.getLocale?.();
    if (locale) headers["accept-language"] = locale;
    if (c.auth && c.auth !== "none") {
      const token = await opts.getDeviceToken?.();
      if (token) headers.authorization = `Bearer ${token}`;
      else if (c.auth === "required") {
        throw new ApiError({ status: 401, code: "no_device_token", message: "device token required" });
      }
    }
    let body: string | undefined;
    if (c.body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(c.body);
    }
    const href = base.startsWith("http") ? url.toString() : `${url.pathname}${url.search}`;
    let res: Response;
    try {
      res = await f(href, {
        method: c.method ?? "GET",
        headers,
        body,
        signal: c.signal,
        ...(opts.fetchInit ?? {}),
      });
    } catch (e) {
      throw new ApiError({
        status: 0,
        code: "network_error",
        message: e instanceof Error ? e.message : "network error",
      });
    }
    if (!res.ok) {
      let payload: { error?: { code?: string; message?: string; details?: unknown; requestId?: string } } =
        {};
      try {
        payload = (await res.json()) as typeof payload;
      } catch {
        /* non-JSON error body */
      }
      throw new ApiError({
        status: res.status,
        code:
          (payload.error?.code as ApiError["code"]) ?? (res.status === 404 ? "not_found" : "internal_error"),
        message: payload.error?.message ?? res.statusText,
        details: payload.error?.details,
        requestId: payload.error?.requestId,
      });
    }
    if (c.schema === null || res.status === 204) return undefined as never;
    const json: unknown = await res.json();
    const parsed = c.schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError({
        status: res.status,
        code: "invalid_response",
        message: z.prettifyError(parsed.error),
        details: parsed.error.issues,
      });
    }
    return parsed.data as never;
  }

  const get = <S extends z.ZodType>(
    path: string,
    schema: S,
    query?: Query,
    auth: Auth = "none",
    s?: Signal,
  ) => call({ path, schema, query, auth, signal: s?.signal });
  const send = <S extends z.ZodType>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    schema: S | null,
    body?: unknown,
    auth: Auth = "required",
  ) => call({ method, path, schema, body, auth });

  const listing = (q: Partial<FeedScopeQuery> | undefined) => ({ ...q }) as Query;
  const svc = (q?: { district?: string; date?: string; year?: number }) => ({ ...q }) as Query;
  const devicePage = <S extends z.ZodType>(path: string, item: S, q?: { cursor?: string; limit?: number }) =>
    get(path, z.object({ items: z.array(item), nextCursor: z.string().nullable() }), q, "required");

  return {
    config: (s?: Signal) => get("/config", ConfigResponseSchema, undefined, "none", s),
    home: (q?: HomeQuery, s?: Signal) => get("/feed/home", HomeFeedSchema, { ...q }, "optional", s),
    /** Personalized feed (requires device). */
    forYou: (q?: Partial<FeedScopeQuery>) => get("/feed/for-you", StoryListingSchema, listing(q), "required"),
    latest: (q?: Partial<FeedScopeQuery>, s?: Signal) =>
      get("/feed/stories", StoryListingSchema, listing(q), "optional", s),
    breaking: (q?: Partial<FeedScopeQuery>) => get("/feed/breaking", StoryListingSchema, listing(q)),
    category: (slug: string, q?: Partial<FeedScopeQuery>, s?: Signal) =>
      get(`/categories/${seg(slug)}/stories`, StoryListingSchema, listing(q), "optional", s),
    topic: (slug: string, q?: Partial<FeedScopeQuery>) =>
      get(`/topics/${seg(slug)}/stories`, StoryListingSchema, listing(q)),
    district: (id: string, q?: Partial<FeedScopeQuery>) =>
      get(`/districts/${seg(id)}/stories`, StoryListingSchema, listing(q)),
    sourceArticles: (id: string, q?: { cursor?: string; limit?: number }) =>
      get(`/sources/${seg(id)}/articles`, ArticleListingSchema, q),
    archive: (date: string, q?: { cursor?: string; limit?: number }) =>
      get(`/archive/${seg(date)}`, ArticleListingSchema, q),
    /** `ref` is a shortId or `{slug}-{shortId}`. */
    story: (ref: string, s?: Signal) =>
      get(`/stories/${seg(ref)}`, StoryDetailSchema, undefined, "optional", s),
    article: (ref: string, s?: Signal) =>
      get(`/articles/${seg(ref)}`, ArticleDetailSchema, undefined, "none", s),
    authors: (q?: { q?: string; limit?: number }) => get("/authors", AuthorListSchema, q),
    author: (key: string, q?: { cursor?: string; limit?: number }) =>
      get(`/authors/${seg(key)}`, AuthorDetailSchema, q),
    likes: {
      get: (subject: "story" | "article", shortId: string) =>
        get(`/likes/${subject}/${seg(shortId)}`, LikeStateSchema, undefined, "optional"),
      like: (subject: "story" | "article", shortId: string) =>
        send("PUT", `/likes/${subject}/${seg(shortId)}`, LikeStateSchema, undefined, "optional"),
      unlike: (subject: "story" | "article", shortId: string) =>
        send("DELETE", `/likes/${subject}/${seg(shortId)}`, LikeStateSchema, undefined, "optional"),
    },
    translation: (articleRef: string, target: "tr" | "en") =>
      get(`/articles/${seg(articleRef)}/translation`, TranslationSchema, { target }),
    sources: (q?: { region?: string }) => get("/sources", SourceListSchema, q),
    source: (id: string) => get(`/sources/${seg(id)}`, PublicSourceSchema),
    topics: () => get("/topics", TopicListSchema),
    search: (q: Partial<SearchQuery> & { q: string }, s?: Signal) =>
      get("/search", SearchResponseSchema, { ...q }, "none", s),
    suggest: (q: string, s?: Signal) => get("/search/suggest", SuggestResponseSchema, { q }, "none", s),
    services: {
      weather: (q?: { district?: string }) => get("/services/weather", WeatherSchema, svc(q)),
      fx: () => get("/services/fx", FxSchema),
      fxAll: () => get("/services/fx", FxWideSchema, { codes: "all" }),
      gold: () => get("/services/gold", GoldSchema),
      prayer: (q?: { district?: string; date?: string }) => get("/services/prayer", PrayerSchema, svc(q)),
      pharmacies: (q?: { district?: string; date?: string }) =>
        get("/services/pharmacies", PharmaciesSchema, svc(q)),
      holidays: (q?: { year?: number }) => get("/services/holidays", HolidaysSchema, svc(q)),
      emergency: () => get("/services/emergency", EmergencySchema),
      outages: () => get("/services/outages", OutagesSchema),
    },
    digest: {
      today: (edition?: "morning" | "evening") => get("/digest/today", DigestSchema, { edition }),
      byDate: (date: string, edition: "morning" | "evening") =>
        get(`/digest/${seg(date)}/${edition}`, DigestSchema),
    },
    devices: {
      /** Lazy: call only on first personalization or push opt-in; the token is returned once. */
      create: (b: DeviceCreate) => send("POST", "/devices", DeviceCreatedSchema, b, "none"),
      me: () => get("/devices/me", ProfileSchema, undefined, "required"),
      patchPrefs: (b: Partial<Prefs>) => send("PATCH", "/devices/me", PrefsSchema, b),
      /** Hard-deletes everything (KVKK). */
      remove: () => send("DELETE", "/devices/me", null),
      export: () => get("/devices/me/export", DeviceExportSchema, undefined, "required"),
      follows: () =>
        get("/devices/me/follows", z.object({ items: z.array(FollowSchema) }), undefined, "required"),
      follow: (b: { kind: string; ref: string }) => send("PUT", "/devices/me/follows", FollowSchema, b),
      unfollow: (b: { kind: string; ref: string }) =>
        send("DELETE", `/devices/me/follows/${seg(b.kind)}/${seg(b.ref)}`, null),
      mutes: () => get("/devices/me/mutes", z.object({ items: z.array(MuteSchema) }), undefined, "required"),
      mute: (b: { kind: string; ref: string }) => send("PUT", "/devices/me/mutes", MuteSchema, b),
      unmute: (b: { kind: string; ref: string }) =>
        send("DELETE", `/devices/me/mutes/${seg(b.kind)}/${seg(b.ref)}`, null),
      bookmarks: (q?: { cursor?: string; limit?: number }) =>
        devicePage("/devices/me/bookmarks", BookmarkSchema, q),
      addBookmark: (b: { subject: "story" | "article"; shortId: string }) =>
        send("PUT", "/devices/me/bookmarks", BookmarkSchema, b),
      removeBookmark: (b: { subject: string; shortId: string }) =>
        send("DELETE", `/devices/me/bookmarks/${seg(b.subject)}/${seg(b.shortId)}`, null),
      history: (q?: { cursor?: string; limit?: number }) =>
        devicePage("/devices/me/history", HistoryEntrySchema, q),
      addHistory: (b: { subject: "story" | "article"; shortId: string }) =>
        send("POST", "/devices/me/history", null, b),
      clearHistory: () => send("DELETE", "/devices/me/history", null),
      setPushToken: (b: PushTokenInput) => send("PUT", "/devices/me/push-token", null, b),
      removePushToken: () => send("DELETE", "/devices/me/push-token", null),
    },
    /** Requires `consent: true` (first-use consent sheet). */
    ask: (b: AskRequest) => send("POST", "/ask", AskResponseSchema, b, "none"),
    /** Fire-and-forget analytics batch; uses the rotating analytics id, never the device token. */
    events: (b: EventBatch) => send("POST", "/events", EventAckSchema, b, "none"),
    report: (b: ReportCreate) => send("POST", "/reports", ReportAckSchema, b, "none"),
    takedown: (b: TakedownCreate) => send("POST", "/takedowns", TakedownAckSchema, b, "none"),
    corrections: () => get("/corrections", CorrectionListSchema),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export type { Page };
