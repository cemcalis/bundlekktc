"use client";

import type { AccountsClient } from "@ada/shared";
import { useSyncExternalStore } from "react";
import { readDeviceToken } from "@/lib/device";

/** Account session token (opaque, rotating). Lives in localStorage next to the device token; never in a cookie. */
const KEY = "ada-session";
let mem: string | null = null;
const subs = new Set<() => void>();

export function readSession(): string | null {
  try {
    return localStorage.getItem(KEY) ?? mem;
  } catch {
    return mem;
  }
}
export function writeSession(token: string | null) {
  mem = token;
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the token lasts for this tab */
  }
  for (const f of subs) f();
}
export function useSignedIn(): boolean {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        subs.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    () => !!readSession(),
    () => false,
  );
}

let client: AccountsClient | undefined;
/**
 * Accounts client without zod on the critical path (same trick as lib/lazy-client.ts): the contract and the client load
 * as one async chunk on the first call; every method is async, so a call-recording proxy behaves identically.
 */
export function accountsApi(): AccountsClient {
  if (client) return client;
  let real: Promise<AccountsClient> | undefined;
  const load = () =>
    (real ??= import("../../../../../packages/shared/src/client/accounts").then((m) =>
      m.createAccountsClient({
        baseUrl: "",
        prefix: "/api",
        getDeviceToken: readDeviceToken,
        getSessionToken: readSession,
        getLocale: () =>
          typeof document === "undefined" ? undefined : document.documentElement.lang || undefined,
      }),
    ));
  client = new Proxy({} as AccountsClient, {
    get: (_t, key) =>
      key === "then" || typeof key === "symbol"
        ? undefined
        : (...args: unknown[]) =>
            load().then((c) => (c[key as keyof AccountsClient] as (...a: unknown[]) => unknown)(...args)),
  });
  return client;
}
