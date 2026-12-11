import { DEFAULT_DISTRICT_ID, MAIN_DISTRICTS } from "@ada/shared";
import { cache } from "react";
import { REVALIDATE, tags } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

const svc = (kind: string, locale: string) =>
  serverApi({ revalidate: REVALIDATE.rehber, tags: [tags.services(kind)], locale });

export const loadWeather = cache((district: string, locale: string) =>
  settle(svc("weather", locale).services.weather({ district })),
);
export const loadFx = cache((locale: string) => settle(svc("fx", locale).services.fx()));
export const loadGold = cache((locale: string) => settle(svc("gold", locale).services.gold()));
export const loadPrayer = cache((district: string, locale: string) =>
  settle(svc("prayer", locale).services.prayer({ district })),
);
export const loadPharmacies = cache((district: string, locale: string) =>
  settle(svc("pharmacies", locale).services.pharmacies({ district })),
);
export const loadHolidays = cache((locale: string) => settle(svc("holidays", locale).services.holidays()));
export const loadEmergency = cache((locale: string) => settle(svc("emergency", locale).services.emergency()));
export const loadOutages = cache((locale: string) => settle(svc("outages", locale).services.outages()));

/** Main districts offered in the Rehber pickers (towns resolve too, but are not listed). */
export const GUIDE_DISTRICTS = MAIN_DISTRICTS;
export { districtLabel, isDistrict, longDate, nf, titleCaseName, todayIso } from "./format";
export { DEFAULT_DISTRICT_ID };
