/**
 * Duty pharmacies. Authoritative publisher: Kıbrıs Türk Eczacılar Birliği (KTEB), https://kteb.org/lists/dplist/
 * (server-rendered HTML table for the whole month, all regions). No robots.txt and no terms page were found;
 * no explicit license -> we treat it as a public notice, fetch rarely (2 requests/day), always attribute and
 * link out, and keep an admin-entered override table. See docs/research/local-services.md section 4.
 */
import type { Pharmacies } from "@ada/shared";
import { decodeEntities } from "../../lib/html-text";
import { KKTC_TZ } from "../../lib/time";
import { zonedToUtcMs } from "../../lib/xml";
import type { MainDistrict } from "./districts";
import { assertOk, type Fetcher } from "./http";

export const KTEB_URL = "https://kteb.org/lists/dplist/?lang=tr";
export const KTEB_PAGE = "https://kteb.org/dp/?lang=tr";
export const PHARMACY_ATTRIBUTION =
  "Nöbetçi eczaneler: Kıbrıs Türk Eczacılar Birliği (kteb.org); resmi liste için Birlik'e başvurun";

export type PharmacyItem = Pharmacies["items"][number];
export interface DutyRow {
  date: string;
  hours: string;
  name: string;
  address: string;
  phone: string | null;
  district: MainDistrict;
}

const MONTHS: Record<string, number> = {
  ocak: 1,
  şubat: 2,
  mart: 3,
  nisan: 4,
  mayıs: 5,
  haziran: 6,
  temmuz: 7,
  ağustos: 8,
  eylül: 9,
  ekim: 10,
  kasım: 11,
  aralık: 12,
};

const clean = (s: string) =>
  decodeEntities(s.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
const lower = (s: string) => s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();

/** Address keywords -> district. Order matters (first hit wins). */
const KEYWORDS: Array<[RegExp, MainDistrict]> = [
  [/lefke\b|yeşilyurt|gemikonağı/, "lefke"],
  [/güzelyurt/, "guzelyurt"],
  [/iskele|karpaz|erenköy|cihangir|mehmetçik|dipkarpaz|bafra|boğaz\b/, "iskele"],
  [/gazimağusa|mağusa|mesarya|beyarmudu|türkmenköy|salamis|vadili|dumlupınar/, "gazimagusa"],
  [/girne|alsancak|lapta|çatalköy|karaoğlanoğlu|doğanköy|bellapais|karakum|karşıyaka|ozanköy/, "girne"],
  [
    /lefkoşa|gönyeli|kermiya|kaymaklı|hamitköy|yenişehir|ortaköy|taşkınköy|göçmenköy|köşklüçiftlik|dikmen|yenikent/,
    "lefkosa",
  ],
];

export function inferDistrict(address: string, hours: string, prev: MainDistrict | null): MainDistrict {
  // Karpaz pharmacies are the only ones with 19:00/20:00 closing hours.
  if (/-\s*(19|20):00/.test(hours)) return "iskele";
  const a = lower(address);
  for (const [re, d] of KEYWORDS) if (re.test(a)) return d;
  return prev ?? "lefkosa"; // rows are grouped by region within each day
}

/** Parse the KTEB "all regions, one month" table. Throws when the structure is unrecognised. */
export function parseKtebList(html: string, year?: number): { rows: DutyRow[]; month: number; year: number } {
  const header = /NÖBETÇİ ECZANE LİSTESİ[\s\S]{0,600}?(\d{4})\)/.exec(html);
  const y = year ?? (header ? Number(header[1]) : new Date().getUTCFullYear());
  const rows: DutyRow[] = [];
  let prev: MainDistrict | null = null;
  let prevDate = "";
  for (const m of html.matchAll(
    /<tr>\s*<td[^>]*>\s*(\d{1,2})\s+([^\s<[]+)\s*\[[^\]<]*\]\s*<\/td>([\s\S]*?)<\/tr>/g,
  )) {
    const month = MONTHS[lower(m[2] as string)];
    if (!month) continue;
    const cells = [...(m[3] as string).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) =>
      clean(c[1] as string),
    );
    if (cells.length < 4) continue;
    const date = `${y}-${String(month).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
    if (date !== prevDate) prev = null;
    prevDate = date;
    const [hours, name, address, phone] = cells as [string, string, string, string];
    const district = inferDistrict(address, hours, prev);
    prev = district;
    rows.push({ date, hours, name, address, phone: phone || null, district });
  }
  if (rows.length === 0) throw new Error("KTEB: no duty rows parsed (page structure changed?)");
  const first = rows[0] as DutyRow;
  return { rows, year: y, month: Number(first.date.slice(5, 7)) };
}

export function rowToItem(r: DutyRow): PharmacyItem {
  const m = /(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})/.exec(r.hours);
  let from: string | null = null;
  let to: string | null = null;
  if (m) {
    const [y, mo, d] = r.date.split("-").map(Number) as [number, number, number];
    const f = zonedToUtcMs(y, mo - 1, d, Number(m[1]), Number(m[2]), 0, 0, KKTC_TZ);
    let tEnd = zonedToUtcMs(y, mo - 1, d, Number(m[3]), Number(m[4]), 0, 0, KKTC_TZ);
    if (tEnd <= f) tEnd += 86_400_000; // "00:00" means midnight at the end of the duty day
    from = new Date(f).toISOString();
    to = new Date(tEnd).toISOString();
  }
  return {
    name: r.name,
    district: r.district,
    address: r.address,
    phone: r.phone,
    lat: null,
    lon: null,
    from,
    to,
    note: null,
  };
}

export async function fetchKteb(fetcher: Fetcher): Promise<DutyRow[]> {
  const r = await fetcher(KTEB_URL, { timeoutMs: 20_000 });
  assertOk(r, "KTEB");
  return parseKtebList(r.text).rows;
}

/** Admin override: a full replacement for one date (kind "pharmacies-admin", key = date). */
export interface AdminDay {
  date: string;
  items: PharmacyItem[];
  verifiedAt: string;
}
