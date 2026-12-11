import type { GrowthSurface } from "@ada/shared";

const LEGAL = new Set([
  "gizlilik",
  "cerez-politikasi",
  "kvkk-aydinlatma",
  "kullanim-kosullari",
  "icerik-kaldirma-ve-telif",
  "kunye",
  "hakkimizda",
  "duzeltmeler",
  "iletisim",
  "reklam",
  "yayinci-basvuru",
]);
const IMMERSIVE = new Set(["kisa", "okuyucu", "oyunlar"]);
const FEED = new Set([
  "konu",
  "ilce",
  "kaynak",
  "yazar",
  "ilgi-alanlari",
  "takip",
  "icerik-magazasi",
  "arsiv",
]);

/** Locale-free pathname (next-intl `usePathname`) -> where the reader is, for the prompt rules. 404 is marked in the DOM. */
export function surfaceOf(pathname: string): GrowthSurface {
  const seg = pathname.split("/").filter(Boolean);
  const first = seg[0];
  if (!first) return "home";
  if (first === "admin") return "admin";
  if (LEGAL.has(first)) return "legal";
  if (IMMERSIVE.has(first)) return "immersive";
  if (first === "ayarlar") return "settings";
  if (first === "kaydedilenler") return "saved";
  if (first === "arama") return "search";
  if (first === "gunun-ozeti" || first === "ozet") return "digest";
  if (first === "haber") return seg.length > 1 ? "story" : "feed";
  if (FEED.has(first)) return "feed";
  if (seg.length >= 2 && !["rehber", "haberlere-sor", "benim-adam", "bot"].includes(first)) return "story"; // /<category>/<slug>-<id>
  if (seg.length === 1 && !["rehber", "haberlere-sor", "benim-adam", "bot"].includes(first)) return "feed"; // /<category>
  return "other";
}
