/** Route for a notification payload: `data.path` (site path), `data.ref`, or a `ada://` URL. */
export function routeForPayload(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  const url = typeof data.url === "string" ? data.url : typeof data.path === "string" ? data.path : null;
  if (url) return mapSitePath(url);
  if (typeof data.shortId === "string") return `/story/${data.shortId}`;
  return null;
}

/** Maps site / universal-link paths (`/haber/x-abc12345`, `/gundem/x-abc12345`) to app routes. */
export function mapSitePath(input: string): string | null {
  let path = input;
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname || "/";
    } catch {
      return null;
    }
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) {
    // custom scheme: ada://story/abc -> /story/abc
    path = `/${path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")}`;
  }
  const query = /^[^#]*(\?[^#]*)/.exec(path)?.[1] ?? "";
  path = path.split("?")[0]?.split("#")[0] ?? path;
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [a, b] = parts;
  if (a === "haber" && b) return `/story/${b}`;
  if (a === "story" && b) return `/story/${b}`;
  if (a === "article" && b) return `/article/${b}`;
  if (a === "rehber") return b ? `/service/${b}` : "/(tabs)/rehber";
  if (a === "konu" && b) return `/topic/${b}`;
  if (a === "kaynak" && b) return `/source/${b}`;
  if (a === "ilce" && b) return `/district/${b}`;
  if (a === "ozet") return "/digest";
  if (a === "gunun-ozeti") return "/gunun-ozeti";
  // widget / launcher-shortcut / Quick Settings tile entry points (docs/WIDGETS.md)
  if (a === "haber-merkezi")
    return `/haber-merkezi${/^\?mode=(breaking|latest|district)$/.test(query) ? query : ""}`;
  if (a === "ara") return "/(tabs)/ara";
  if (a === "kisa") return "/(tabs)/kisa";
  if (parts.length === 2 && /-[a-z0-9]{8}$/.test(parts[1] ?? "")) return `/article/${parts[1]}`;
  return null;
}
