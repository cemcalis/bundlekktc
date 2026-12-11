/** Pure helpers for the widget bridge (unit-tested in test/widgets.test.ts). */

export interface WidgetConfigInput {
  apiUrl: string;
  /** App UI language (`tr`, `en`, ...). Widgets render tr and en; everything else falls back to en. */
  locale: string;
  district: string | null;
}

/** The JSON the native widgets read (iOS: App Group key `ada.widget.config`, Android: AdaWidgets.configure args). */
export function widgetConfig(i: WidgetConfigInput) {
  return {
    apiUrl: i.apiUrl.replace(/\/+$/, ""),
    lang: i.locale.slice(0, 2).toLowerCase(),
    district: i.district ?? "",
  };
}

/** `group.<bundle id>`: must equal the entitlement app.config.ts gives the app and the widget target. */
export const appGroupFor = (bundleId: string) => `group.${bundleId}`;

export const IOS_KEYS = { config: "ada.widget.config", snapshot: "ada.widget.snapshot" } as const;

/** Refresh the widgets at most this often when the app comes to the foreground. */
export const FOREGROUND_REFRESH_MS = 10 * 60_000;

export function snapshotUrl(apiUrl: string, lang: string, district: string | null): string {
  const q = new URLSearchParams({ n: "5", img: "1", lang });
  if (district) q.set("district", district);
  return `${apiUrl.replace(/\/+$/, "")}/v1/widget/top?${q.toString()}`;
}

/** A snapshot is only stored when it parses and has stories (never overwrite a good one with an error body). */
export function validSnapshot(text: string): boolean {
  try {
    const o = JSON.parse(text) as { v?: unknown; items?: unknown };
    return o.v === 1 && Array.isArray(o.items) && o.items.length > 0 && text.length < 16 * 1024;
  } catch {
    return false;
  }
}

export type PinKind = "top" | "story" | "hub";

export interface WidgetStatus {
  widgets: number;
  lastFetch: number;
  items: number;
  notificationsAllowed: boolean;
  hubNotification: boolean;
}
