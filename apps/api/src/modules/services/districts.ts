import districtsJson from "../../../data/services/districts.json";

export const MAIN_DISTRICTS = ["lefkosa", "girne", "gazimagusa", "guzelyurt", "iskele", "lefke"] as const;
export type MainDistrict = (typeof MAIN_DISTRICTS)[number];

export interface DistrictInfo {
  id: string;
  kind: string;
  name_tr: string;
  lat: number;
  lon: number;
}
export const DISTRICTS: DistrictInfo[] = (districtsJson as { districts: DistrictInfo[] }).districts;

export function districtInfo(id: string): DistrictInfo {
  const d = DISTRICTS.find((x) => x.id === id);
  if (!d) throw new Error(`unknown district ${id}`);
  return d;
}

/** Towns inherit the administrative district for pharmacies / weather caching. */
export const PARENT_DISTRICT: Record<string, MainDistrict> = {
  alsancak: "girne",
  lapta: "girne",
  degirmenlik: "lefkosa",
  gecitkale: "gazimagusa",
  tatlisu: "iskele",
  dipkarpaz: "iskele",
};
export const parentDistrict = (id: string): MainDistrict =>
  (MAIN_DISTRICTS as readonly string[]).includes(id)
    ? (id as MainDistrict)
    : (PARENT_DISTRICT[id] ?? "lefkosa");

/** Round to 4 decimals (MET Norway terms: max 4 decimals, improves cacheability). */
export const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
