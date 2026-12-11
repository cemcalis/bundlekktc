import type { Emergency, Holidays } from "@ada/shared";
import emergencyJson from "../../../data/services/emergency.json";
import holidaysJson from "../../../data/services/holidays.json";

interface HolidayRow {
  date: string;
  endDate: string | null;
  nameTr: string;
  nameEn: string;
  kind: Holidays["items"][number]["kind"];
  confidence: string;
  uncertaintyDays: number;
  sources: string[];
}

export const HOLIDAY_YEARS = [2026, 2027, 2028, 2029, 2030];
export const HOLIDAYS_ATTRIBUTION =
  "Resmi tatiller: KKTC takvimleri; dini bayram tarihleri hesaplanmıştır, ±1 gün sapma olabilir";

export function holidaysFor(year: number, fetchedAt: string): Holidays {
  const meta = (holidaysJson as { _meta: { verified_at: string } })._meta;
  const items = (holidaysJson as unknown as { items: HolidayRow[] }).items
    .filter((h) => h.date.startsWith(`${year}-`))
    .map((h) => ({
      date: h.date,
      endDate: h.endDate,
      // Uncertain (+-1 day) entries are labelled in the name so every client shows it without schema changes.
      nameTr: h.uncertaintyDays > 0 ? `${h.nameTr} (tarih ±1 gün değişebilir)` : h.nameTr,
      nameEn: h.uncertaintyDays > 0 ? `${h.nameEn} (date may shift by ±1 day)` : h.nameEn,
      kind: h.kind,
    }));
  return {
    year,
    source: `KKTC official calendars (verified ${meta.verified_at})`,
    sourceUrl: "https://en.wikipedia.org/wiki/Public_holidays_in_Northern_Cyprus",
    fetchedAt,
    stale: false,
    items,
  };
}

export function emergencyList(fetchedAt: string): Emergency {
  const j = emergencyJson as unknown as {
    _meta: { verified_at: string };
    items: Array<Emergency["items"][number] & { sourceUrl?: string }>;
  };
  return {
    source: `KKTC official pages (verified ${j._meta.verified_at})`,
    sourceUrl: "https://www.polis.gov.ct.tr/",
    fetchedAt,
    stale: false,
    items: j.items.map(({ sourceUrl: _s, ...rest }) => rest),
  };
}

export interface LinkOut {
  title: string;
  url: string;
  note: string;
  verified: boolean;
}
export const LINKS = {
  outages: {
    items: [
      {
        title: "Kıb-Tek duyuruları (planlı kesintiler)",
        url: "https://www.kibtek.com/",
        note: "Elektrik Kurumu resmi sitesi; RSS: /feed/",
        verified: true,
      },
      {
        title: "Kıb-Tek iletişim / arıza",
        url: "https://www.kibtek.com/iletisim/",
        note: "Santral +90 392 228 55 55",
        verified: true,
      },
    ] as LinkOut[],
    /** Hint for the feed classifier: articles matching these terms belong to topic "kesinti". */
    topicHint: {
      topic: "kesinti",
      keywords: [
        "elektrik kesintisi",
        "planlı kesinti",
        "kıb-tek",
        "su kesintisi",
        "arıza",
        "enerji kesintisi",
        "yük atma",
      ],
    },
  },
  flights: {
    items: [
      {
        title: "Ercan Havalimanı (uçuş bilgisi)",
        url: "https://www.ercanairport.com/",
        note: "Resmi havalimanı sitesi",
        verified: true,
      },
    ] as LinkOut[],
  },
  ferries: {
    items: [
      {
        title: "Kıbrıs Denizcilik (feribot)",
        url: "https://kibrisdenizcilik.com/",
        note: "Operatör sitesi; seferleri doğrulayın",
        verified: false,
      },
      {
        title: "Ferrymaster",
        url: "https://ferrymaster.com/",
        note: "Operatör sitesi; seferleri doğrulayın",
        verified: false,
      },
    ] as LinkOut[],
  },
};
