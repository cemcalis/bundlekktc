import { z } from "zod";
import {
  AccountExportSchema,
  AccountProvidersSchema,
  AccountSchema,
  AccountSessionsSchema,
  PasskeyOptionsSchema,
  SessionInfoSchema,
  SignInResultSchema,
} from "../contract/accounts";
import { ApiError } from "./errors";

export interface AccountsClientOptions {
  /** "" for same-origin rewrites (web, with prefix "/api"). */
  baseUrl: string;
  prefix?: string;
  fetch?: typeof fetch;
  getDeviceToken: () => string | null | undefined;
  getSessionToken: () => string | null | undefined;
  getLocale?: () => string | undefined;
}

/**
 * Client for /v1/accounts/* (docs/GROWTH.md). Sign-in calls carry the device token (so the anonymous profile can merge);
 * management calls carry the session token. Every response is parsed with the contract schema.
 */
export function createAccountsClient(o: AccountsClientOptions) {
  const f = o.fetch ?? globalThis.fetch;
  const base = o.baseUrl.replace(/\/+$/, "") + (o.prefix ?? "");
  async function call<S extends z.ZodType>(
    method: string,
    path: string,
    schema: S | null,
    who: "device" | "session" | "none" | "either",
    body?: unknown,
  ): Promise<z.output<S>> {
    const headers: Record<string, string> = { accept: "application/json" };
    const loc = o.getLocale?.();
    if (loc) headers["accept-language"] = loc;
    const token =
      who === "device"
        ? o.getDeviceToken()
        : who === "session"
          ? o.getSessionToken()
          : who === "either"
            ? (o.getSessionToken() ?? o.getDeviceToken())
            : null;
    if (token) headers.authorization = `Bearer ${token}`;
    else if (who === "device" || who === "session")
      throw new ApiError({ status: 401, code: "no_device_token", message: `${who} token required` });
    if (body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await f(`${base}/v1/accounts${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw new ApiError({
        status: 0,
        code: "network_error",
        message: e instanceof Error ? e.message : "network error",
      });
    }
    if (!res.ok) {
      let p: { error?: { code?: string; message?: string; details?: unknown } } = {};
      try {
        p = (await res.json()) as typeof p;
      } catch {
        /* non-JSON error */
      }
      throw new ApiError({
        status: res.status,
        code: (p.error?.code as ApiError["code"]) ?? "internal_error",
        message: p.error?.message ?? res.statusText,
        details: p.error?.details,
      });
    }
    if (!schema || res.status === 204) return undefined as never;
    const parsed = schema.safeParse(await res.json());
    if (!parsed.success)
      throw new ApiError({
        status: res.status,
        code: "invalid_response",
        message: z.prettifyError(parsed.error),
      });
    return parsed.data as never;
  }
  return {
    providers: () => call("GET", "/providers", AccountProvidersSchema, "none"),
    requestCode: (email: string, locale?: string) =>
      call("POST", "/email/request", z.object({ ok: z.literal(true), resendAfterSec: z.number() }), "none", {
        email,
        locale,
      }),
    verifyCode: (email: string, code: string) =>
      call("POST", "/email/verify", SignInResultSchema, "device", { email, code }),
    oauth: (provider: "apple" | "google", idToken: string, nonce: string) =>
      call("POST", `/${provider}`, SignInResultSchema, "device", { idToken, nonce }),
    passkeyRegisterOptions: () => call("POST", "/passkeys/register/options", PasskeyOptionsSchema, "either"),
    passkeyRegisterVerify: (b: {
      challengeId: string;
      credential: Record<string, unknown>;
      label?: string;
    }) =>
      call(
        "POST",
        "/passkeys/register/verify",
        z.union([SignInResultSchema, z.object({ account: AccountSchema })]),
        "either",
        b,
      ),
    passkeyLoginOptions: () => call("POST", "/passkeys/login/options", PasskeyOptionsSchema, "none"),
    passkeyLoginVerify: (b: { challengeId: string; credential: Record<string, unknown> }) =>
      call("POST", "/passkeys/login/verify", SignInResultSchema, "device", b),
    me: () => call("GET", "/me", AccountSchema, "session"),
    refresh: () => call("POST", "/session/refresh", SessionInfoSchema, "session"),
    sessions: () => call("GET", "/sessions", AccountSessionsSchema, "session"),
    endSession: (id: string) => call("DELETE", `/sessions/${encodeURIComponent(id)}`, null, "session"),
    signOut: (all = false) => call("POST", "/signout", null, "session", { all }),
    export: () => call("GET", "/export", AccountExportSchema, "session"),
    remove: () => call("DELETE", "/me", null, "session"),
  };
}
export type AccountsClient = ReturnType<typeof createAccountsClient>;
