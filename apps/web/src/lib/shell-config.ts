import { brand, CATEGORIES, type CategorySlug, type ConfigResponse } from "@ada/shared";
import { REVALIDATE, tags } from "./api/cache";
import { settle } from "./api/errors";
import { serverApi } from "./api/server";

export interface ShellConfig {
  /** True when values came from the live API (false = static fallback, API down). */
  live: boolean;
  categories: CategorySlug[];
  electionBanner: string | null;
  features: Partial<ConfigResponse["features"]>;
  legal: Record<string, string>;
  socials: Record<string, string>;
}

/** Shell config with graceful fallback: header/footer must render even when the API is down. */
export async function getShellConfig(locale: string): Promise<ShellConfig> {
  const res = await settle(
    serverApi({ revalidate: REVALIDATE.config, tags: [tags.config()], locale, timeoutMs: 2500 }).config(),
  );
  const fallback: ShellConfig = {
    live: false,
    categories: CATEGORIES.map((c) => c.slug),
    electionBanner: null,
    features: {},
    legal: {},
    socials: { ...brand.socials },
  };
  if (!res.ok) return fallback;
  const c = res.data;
  return {
    live: true,
    categories: c.categories.map((x) => x.slug),
    electionBanner: c.features.electionMode ? c.electionBanner : null,
    features: c.features,
    legal: c.legal,
    socials: { ...brand.socials, ...c.brand.socials },
  };
}

/** Legal routes owned by the legal-pages agent (BRIEF §5). */
export const LEGAL_LINKS = [
  { key: "about", href: "/hakkimizda" },
  { key: "contact", href: "/iletisim" },
  { key: "advertise", href: "/reklam" },
  { key: "privacy", href: "/gizlilik" },
  { key: "terms", href: "/kullanim-kosullari" },
  { key: "imprint", href: "/kunye" },
  { key: "cookies", href: "/cerez-politikasi" },
  { key: "kvkk", href: "/kvkk-aydinlatma" },
  { key: "takedown", href: "/icerik-kaldirma-ve-telif" },
  { key: "publisher", href: "/yayinci-basvuru" },
  { key: "corrections", href: "/duzeltmeler" },
  { key: "bot", href: "/bot" },
] as const;

/** Personal pages (device profile) + Rehber/digest/ask entry points, shown in the footer. */
export const ME_LINKS = [
  { key: "guide", href: "/rehber" },
  { key: "digest", href: "/ozet" },
  { key: "kisa", href: "/kisa" },
  { key: "store", href: "/icerik-magazasi" },
  { key: "games", href: "/oyunlar" },
  { key: "myAda", href: "/benim-adam" },
  { key: "interests", href: "/ilgi-alanlari" },
  { key: "reader", href: "/okuyucu" },
  { key: "ask", href: "/haberlere-sor" },
  { key: "saved", href: "/kaydedilenler" },
  { key: "following", href: "/takip" },
  { key: "settings", href: "/ayarlar" },
] as const;
