import type { ApiClient } from "@ada/shared";

type Options = Parameters<
  typeof import("../../../../packages/shared/src/client/api-client").createApiClient
>[0];

/**
 * `createApiClient` without the zod contract on the critical path: every call returns the same promise the real
 * client would, but the contract and the client are fetched (one async chunk) when the first call is made. All client
 * methods are async, so a call-recording proxy is behaviour-compatible (`api.devices.me()`, `api.feed.home({...})`).
 */
export function createApiClient(opts: Options): ApiClient {
  let real: Promise<ApiClient> | undefined;
  const load = () =>
    // biome-ignore lint/suspicious/noAssignInExpressions: memoised dynamic import
    (real ??= import("../../../../packages/shared/src/client/api-client").then(
      (m) => m.createApiClient(opts) as ApiClient,
    ));
  const node = (path: string[]): unknown =>
    new Proxy(() => undefined, {
      get: (_t, key) => (key === "then" || typeof key === "symbol" ? undefined : node([...path, key])),
      apply: (_t, _this, args: unknown[]) =>
        load().then((client) => {
          let target = client as unknown as Record<string, unknown>;
          for (const k of path.slice(0, -1)) target = target[k] as Record<string, unknown>;
          return (target[path.at(-1) as string] as (...a: unknown[]) => unknown)(...args);
        }),
    });
  return node([]) as ApiClient;
}
