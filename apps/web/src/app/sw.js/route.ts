import { brand } from "@ada/shared";

export const dynamic = "force-static";

/**
 * Service worker (site-root scope). Offline model:
 *  - pages: network first (5 s), last 60 visited pages (feed, Kısa, opened stories, reader) reopen offline
 *  - data: last feeds, digests and services; story JSON for opened/preloaded stories; ignoreSearch fallback for feeds
 *  - saved: the client posts "cache-saved" with the URLs of bookmarked stories; they are kept (never trimmed)
 *  - background refresh: "refresh-feed" message (tab visible again / online) and periodicsync "ada-refresh"
 *  - web push: "push" shows a notification from the encrypted JSON payload; "notificationclick" deep-links
 * Everything lives in `ada-*` caches; a new version name drops the old ones on activate.
 */
const SW = `
const V = "ada-v2";
const PAGES = V + "-pages", DATA = V + "-data", STORIES = V + "-stories", SAVED = V + "-saved", STATIC = V + "-static", IMG = V + "-img";
const OFFLINE = "/offline.html";
const BRAND = ${JSON.stringify(brand.name)};
const FEED_URLS = ["/api/v1/feed/stories?limit=30"];
const REFRESH_PAGES = ["/", "/kisa"];
const trim = async (name, max) => {
  const c = await caches.open(name); const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
};
const tell = async (msg) => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg); };
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, "/icon-192.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("ada-") && !k.startsWith(V)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
const lookup = async (req, names, opts) => {
  for (const n of names) { const hit = await (await caches.open(n)).match(req, opts); if (hit) return hit; }
  return undefined;
};
const networkFirst = async (req, cacheName, max, timeoutMs, fallbackNames, matchOpts) => {
  const c = await caches.open(cacheName);
  try {
    const res = await withTimeout(fetch(req), timeoutMs);
    if (res.ok) { c.put(req, res.clone()); trim(cacheName, max); }
    return res;
  } catch (err) {
    const hit = await lookup(req, [cacheName].concat(fallbackNames || []), matchOpts);
    if (hit) return hit;
    throw err;
  }
};
const offlineJson = () => new Response(JSON.stringify({ error: { code: "offline", message: "offline" } }), { status: 503, headers: { "content-type": "application/json" } });
const refresh = async () => {
  const data = await caches.open(DATA);
  const pages = await caches.open(PAGES);
  let ok = 0;
  await Promise.all(FEED_URLS.map((u) => fetch(u).then((r) => { if (r.ok) { data.put(u, r.clone()); ok++; } }).catch(() => undefined)));
  await Promise.all(REFRESH_PAGES.map((u) => fetch(u).then((r) => { if (r.ok) pages.put(u, r.clone()); }).catch(() => undefined)));
  if (ok > 0) await tell({ type: "feed-refreshed" });
  return ok;
};
const cacheSaved = async (urls) => {
  const c = await caches.open(SAVED);
  let n = 0;
  await Promise.all((urls || []).slice(0, 60).map(async (u) => {
    try {
      const url = new URL(u, location.origin);
      if (url.origin !== location.origin) return;
      const r = await fetch(url.pathname + url.search);
      if (r.ok) { await c.put(url.pathname + url.search, r); n++; }
    } catch (e) { /* offline: try again next time */ }
  }));
  await tell({ type: "saved-cached", count: n });
};
const uncacheSaved = async (urls) => { const c = await caches.open(SAVED); await Promise.all((urls || []).map((u) => c.delete(u))); };
self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "cache-saved") e.waitUntil(cacheSaved(d.urls));
  else if (d.type === "uncache-saved") e.waitUntil(uncacheSaved(d.urls));
  else if (d.type === "refresh-feed") e.waitUntil(refresh());
  else if (d.type === "skip-waiting") self.skipWaiting();
});
self.addEventListener("periodicsync", (e) => { if (e.tag === "ada-refresh") e.waitUntil(refresh()); });
self.addEventListener("sync", (e) => { if (e.tag === "ada-refresh") e.waitUntil(refresh()); });
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.startsWith("/admin") || p.startsWith("/api/v1/devices") || p.startsWith("/api/v1/ask") || p.startsWith("/api/v1/push") || p.startsWith("/sw.js")) return;
  if (req.mode === "navigate") {
    e.respondWith(networkFirst(req, PAGES, 60, 5000, [SAVED]).catch(async () => (await lookup(req, [PAGES, SAVED], { ignoreSearch: true })) || caches.match(OFFLINE)));
    return;
  }
  if (p.startsWith("/api/v1/stories/")) {
    e.respondWith(networkFirst(req, STORIES, 80, 4000, [SAVED]).catch(offlineJson));
    return;
  }
  if (p.startsWith("/api/v1/feed/") || p.startsWith("/api/v1/services/") || p.startsWith("/api/v1/digest/")) {
    const feed = p.startsWith("/api/v1/feed/");
    e.respondWith(networkFirst(req, DATA, 30, 4000, [], feed ? { ignoreSearch: true } : undefined).catch(offlineJson));
    return;
  }
  if (p.startsWith("/_next/static/") || p.startsWith("/brand/") || /\\.(png|svg|ico|woff2)$/.test(p)) {
    e.respondWith(caches.open(STATIC).then(async (c) => { const hit = await c.match(req); if (hit) return hit; const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }));
    return;
  }
  if (p.startsWith("/api/v1/img/")) {
    e.respondWith(caches.open(IMG).then(async (c) => { const hit = await c.match(req); const net = fetch(req).then((res) => { if (res.ok) { c.put(req, res.clone()); trim(IMG, 120); } return res; }).catch(() => hit); return hit || net; }));
  }
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  const title = d.title || BRAND;
  const path = typeof d.path === "string" && (d.path.startsWith("/") || d.path.startsWith("https://")) ? d.path : "/";
  const opts = {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: false,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    // breaking pushes stay on screen until dismissed; everything else follows the OS default
    requireInteraction: d.tier === "breaking",
    data: { path, ot: typeof d.ot === "string" ? d.ot : "" },
  };
  if (typeof d.image === "string" && d.image.startsWith("https://")) opts.image = d.image;
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const target = new URL(data.path || "/", location.origin).href;
  // open beacon (delivery -> open rate in Push Studio); the unguessable token needs no cookie
  const beacon = data.ot ? fetch("/api/v1/push/opened", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: data.ot }), keepalive: true }).catch(() => undefined) : Promise.resolve();
  e.waitUntil(Promise.all([beacon, self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ("focus" in c) { c.focus(); if ("navigate" in c) return c.navigate(target); return; } }
    return self.clients.openWindow(target);
  })]));
});
`;

export function GET() {
  return new Response(`// ${brand.name} service worker\n${SW}`, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
      "service-worker-allowed": "/",
    },
  });
}
