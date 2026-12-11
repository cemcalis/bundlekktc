import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const here = dirname(fileURLToPath(import.meta.url));
const apiUrl = (process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
const isProd = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Full script-src CSP (nonce-based) is added with the real UI; these directives are safe now.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Lets smoke/CI builds go to a private directory without clobbering a running `next dev` (.next).
  distDir: process.env.ADA_WEB_DIST_DIR ?? ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  // Monorepo: trace dependencies from the repo root so standalone output includes workspace packages.
  outputFileTracingRoot: join(here, "../.."),
  transpilePackages: ["@ada/shared", "@ada/tokens"],
  // Browser bundle only: the `@ada/shared` barrel drags the whole zod contract (45 kB gzip) into every route.
  // The slice keeps brand/constants/text/ApiError and loads the real API client lazily (src/lib/shared-browser.ts).
  turbopack: { resolveAlias: { "@ada/shared": { browser: "./src/lib/shared-browser.ts" } } },
  async rewrites() {
    // The API serves /v1/*, so /api/v1/x -> {API}/v1/x
    // Short links (/l/:code, 302 no-store) and social cards (/og/*) live on the API but are minted on the public domain.
    return [
      { source: "/api/:path*", destination: `${apiUrl}/:path*` },
      { source: "/l/:code", destination: `${apiUrl}/l/:code` },
      { source: "/og/:path*", destination: `${apiUrl}/og/:path*` },
      // robots.txt, /sitemaps/*, /feed/* are route handlers (src/app) that proxy the API SEO endpoints (web-rest).
      // The IndexNow key file must live on the site origin: the API serves it.
      { source: "/:key([a-zA-Z0-9]{8,64}).txt", destination: `${apiUrl}/v1/seo/indexnow/:key.txt` },
    ];
  },
  async redirects() {
    // The header search form and the JSON-LD SearchAction target /ara; the page lives at /arama.
    return [
      { source: "/ara", destination: "/arama", permanent: false },
      { source: "/:locale(en|de|ru|ar|fa|el|fr)/ara", destination: "/:locale/arama", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
