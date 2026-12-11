/** Feed density (G33): "card" (photo cards) or "list" (one row per story). Cookie `ada-density`, no personal data. */
export const DENSITY_COOKIE = "ada-density";
export type Density = "card" | "list";

export function parseDensity(value: string | null | undefined): Density {
  return value === "list" ? "list" : "card";
}

/** Static pre-paint script: copies the cookie into <html data-density> so a cached shell never flashes the wrong layout. */
export const densityInitScript =
  "try{var m=document.cookie.match(/(?:^|; )ada-density=(list|card)/);if(m&&m[1]==='list')document.documentElement.setAttribute('data-density','list')}catch(e){}";

export function writeDensity(d: Density): void {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: tiny first-party preference cookie read by a static pre-paint script (no Cookie Store API in Safari)
    document.cookie = `${DENSITY_COOKIE}=${d}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    if (d === "list") document.documentElement.setAttribute("data-density", "list");
    else document.documentElement.removeAttribute("data-density");
  } catch {
    /* cookies blocked: the choice only lasts for this page view */
  }
}

export function readDensity(): Density {
  try {
    return parseDensity(document.documentElement.getAttribute("data-density"));
  } catch {
    return "card";
  }
}
