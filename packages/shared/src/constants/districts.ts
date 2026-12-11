/** Verified in apps/api/data/services/districts.json (OSM Nominatim primary, Wikidata cross-check). */
export type DistrictKind = "district" | "town";

export interface DistrictDef {
  id: string;
  kind: DistrictKind;
  tr: string;
  en: string;
  lat: number;
  lon: number;
  /** Parent district id for towns; equals `id` for districts. */
  parent: string;
}

export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: "lefkosa",
    kind: "district",
    tr: "Lefkoşa",
    en: "Nicosia",
    lat: 35.1854,
    lon: 33.361,
    parent: "lefkosa",
  },
  { id: "girne", kind: "district", tr: "Girne", en: "Kyrenia", lat: 35.3396, lon: 33.3205, parent: "girne" },
  {
    id: "gazimagusa",
    kind: "district",
    tr: "Gazimağusa",
    en: "Famagusta",
    lat: 35.1205,
    lon: 33.9388,
    parent: "gazimagusa",
  },
  {
    id: "guzelyurt",
    kind: "district",
    tr: "Güzelyurt",
    en: "Morphou",
    lat: 35.1984,
    lon: 32.9929,
    parent: "guzelyurt",
  },
  {
    id: "iskele",
    kind: "district",
    tr: "İskele",
    en: "Trikomo",
    lat: 35.2857,
    lon: 33.8931,
    parent: "iskele",
  },
  { id: "lefke", kind: "district", tr: "Lefke", en: "Lefka", lat: 35.1139, lon: 32.8499, parent: "lefke" },
  {
    id: "alsancak",
    kind: "town",
    tr: "Alsancak",
    en: "Karavas",
    lat: 35.3394,
    lon: 33.1961,
    parent: "girne",
  },
  { id: "lapta", kind: "town", tr: "Lapta", en: "Lapithos", lat: 35.3387, lon: 33.1723, parent: "girne" },
  {
    id: "degirmenlik",
    kind: "town",
    tr: "Değirmenlik",
    en: "Kythrea",
    lat: 35.2476,
    lon: 33.4807,
    parent: "lefkosa",
  },
  {
    id: "gecitkale",
    kind: "town",
    tr: "Geçitkale",
    en: "Lefkoniko",
    lat: 35.2605,
    lon: 33.7322,
    parent: "gazimagusa",
  },
  {
    id: "tatlisu",
    kind: "town",
    tr: "Tatlısu",
    en: "Akanthou",
    lat: 35.3726,
    lon: 33.7534,
    parent: "iskele",
  },
  {
    id: "dipkarpaz",
    kind: "town",
    tr: "Dipkarpaz",
    en: "Rizokarpaso",
    lat: 35.5977,
    lon: 34.3807,
    parent: "iskele",
  },
];

/** The six administrative districts used by the district selector. */
export const MAIN_DISTRICTS: readonly DistrictDef[] = DISTRICTS.filter((d) => d.kind === "district");
export const DISTRICT_IDS = DISTRICTS.map((d) => d.id) as [string, ...string[]];
export const DEFAULT_DISTRICT_ID = "lefkosa";

export function findDistrict(id: string): DistrictDef | undefined {
  return DISTRICTS.find((d) => d.id === id);
}
