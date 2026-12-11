/** Reading size (G21): normal / large / extra large = 100 / 115 / 130 % of the root size. All type is rem, so everything follows. */
export const TEXT_COOKIE = "ada-text";
export const TEXT_SIZES = ["m", "l", "xl"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export function parseTextSize(v: string | null | undefined): TextSize {
  return TEXT_SIZES.find((s) => s === v) ?? "m";
}
export function nextTextSize(s: TextSize): TextSize {
  return TEXT_SIZES[(TEXT_SIZES.indexOf(s) + 1) % TEXT_SIZES.length] as TextSize;
}

/** Static pre-paint script: cookie -> <html data-text>. */
export const textInitScript =
  "try{var m=document.cookie.match(/(?:^|; )ada-text=(l|xl)/);if(m)document.documentElement.setAttribute('data-text',m[1])}catch(e){}";

export function readTextSize(): TextSize {
  try {
    return parseTextSize(document.documentElement.getAttribute("data-text"));
  } catch {
    return "m";
  }
}
export function writeTextSize(s: TextSize): void {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: tiny first-party preference cookie read by a static pre-paint script (no Cookie Store API in Safari)
    document.cookie = `${TEXT_COOKIE}=${s}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    if (s === "m") document.documentElement.removeAttribute("data-text");
    else document.documentElement.setAttribute("data-text", s);
  } catch {
    /* cookies blocked: lasts for this page view */
  }
}
