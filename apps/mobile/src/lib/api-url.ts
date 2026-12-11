/** Pure API-origin resolution (unit-tested). The RN-facing wrapper is `src/lib/env.ts`. */
export interface ApiUrlInput {
  /** EXPO_PUBLIC_API_URL / extra.apiUrl: wins when it is a non-empty string (anything else is ignored). */
  explicit?: unknown;
  /** Metro host as "host:port" (Constants.expoConfig.hostUri). */
  hostUri?: string | null;
  platform: "ios" | "android" | "web";
  /** window.location.hostname on web. */
  webHostname?: string | null;
  /** window.location.origin on web (used for the same-origin /api fallback in production). */
  webOrigin?: string | null;
  dev: boolean;
  /** Production fallback when nothing else is configured (a *.example host counts as "not configured"). */
  productionUrl: string;
  port?: number;
}

/**
 * How the origin was found. `unconfigured` means a production build with no EXPO_PUBLIC_API_URL and no usable
 * fallback: the app shows a clear configuration screen instead of firing requests at a placeholder host.
 */
export type ApiUrlSource =
  | "explicit"
  | "dev"
  | "web-local"
  | "web-same-origin"
  | "production"
  | "unconfigured";

export interface ApiConfig {
  url: string;
  source: ApiUrlSource;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const isPlaceholder = (url: string) => {
  try {
    return new URL(url).hostname.endsWith(".example");
  } catch {
    return true;
  }
};
const strip = (u: string) => u.replace(/\/+$/, "");

/** Never throws. */
export function resolveApiConfig(i: ApiUrlInput): ApiConfig {
  const explicit = typeof i.explicit === "string" ? i.explicit.trim() : "";
  if (explicit) return { url: strip(explicit), source: "explicit" };
  const port = i.port ?? 4000;
  if (i.dev) {
    if (i.platform === "web") return { url: `http://${i.webHostname || "localhost"}:${port}`, source: "dev" };
    const host = i.hostUri
      ?.replace(/^[a-z]+:\/\//, "")
      .split("/")[0]
      ?.replace(/:\d+$/, "");
    if (!host || LOOPBACK.has(host)) {
      // Android emulator reaches the host machine through 10.0.2.2; the iOS simulator shares localhost.
      return { url: `http://${i.platform === "android" ? "10.0.2.2" : "localhost"}:${port}`, source: "dev" };
    }
    return { url: `http://${host}:${port}`, source: "dev" };
  }
  if (i.platform === "web") {
    // `expo export --platform web` served locally for preview/screenshots: talk to a local API.
    if (!i.webHostname || LOOPBACK.has(i.webHostname)) {
      return { url: `http://${i.webHostname || "localhost"}:${port}`, source: "web-local" };
    }
    // Deployed web build: the Caddy front door proxies /api/* to the API (deploy/Caddyfile).
    if (i.webOrigin?.startsWith("http"))
      return { url: `${strip(i.webOrigin)}/api`, source: "web-same-origin" };
  }
  if (isPlaceholder(i.productionUrl)) return { url: strip(i.productionUrl), source: "unconfigured" };
  return { url: strip(i.productionUrl), source: "production" };
}

export function resolveApiUrl(i: ApiUrlInput): string {
  return resolveApiConfig(i).url;
}
