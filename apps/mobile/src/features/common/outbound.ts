import type { Outbound } from "@ada/shared";
import * as WebBrowser from "expo-web-browser";
import { track } from "@/data";

/** Opens the publisher page in the in-app browser. The API already put the UTM on `ctaUrl`. */
export async function openOutbound(
  o: Pick<Outbound, "ctaUrl" | "url" | "domain">,
  surface: string,
  ref?: string,
) {
  track("outbound_click", { surface, domain: o.domain, ref: ref ?? "" });
  try {
    await WebBrowser.openBrowserAsync(o.ctaUrl || o.url, {
      toolbarColor: undefined,
      enableBarCollapsing: true,
    });
  } catch {
    /* no browser available: ignore */
  }
}

/** Legal / marketing pages on the site. */
export async function openWeb(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    /* ignore */
  }
}
