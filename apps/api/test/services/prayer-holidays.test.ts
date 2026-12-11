import { describe, expect, it } from "vitest";
import { prayerForDay } from "../../src/modules/services/prayer";
import { emergencyList, holidaysFor } from "../../src/modules/services/static-data";
import { fx, NOW } from "./helpers";

type Ref = Record<string, Array<{ d: string; t: string[] }>>;
const ref = JSON.parse(fx("diyanet-kktc-2026-11.json")) as Ref;
const KEYS = ["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"] as const;
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

describe("prayer times vs Diyanet KKTC tables", () => {
  for (const [district, days] of Object.entries(ref)) {
    it(`${district}: every prayer within 1 minute on ${days.length} days`, () => {
      for (const day of days) {
        const [dd, mm, yy] = day.d.split(".");
        const p = prayerForDay(district, `${yy}-${mm}-${dd}`, NOW);
        KEYS.forEach((k, i) => {
          const delta = Math.abs(toMin(p.times[k]) - toMin((day.t as string[])[i] as string));
          expect(delta, `${district} ${day.d} ${k}`).toBeLessThanOrEqual(1);
        });
      }
    });
  }
  it("returns the next prayer for today and null for other days", () => {
    const today = prayerForDay("lefkosa", "2026-11-26", NOW); // 11:00 local -> ogle next
    expect(today.next?.name).toBe("ogle");
    expect(prayerForDay("lefkosa", "2026-11-27", NOW).next).toBeNull();
    const late = prayerForDay("lefkosa", "2026-11-26", Date.parse("2026-11-26T20:00:00Z"));
    expect(late.next?.name).toBe("imsak");
    expect(Date.parse(late.next?.at ?? "")).toBeGreaterThan(Date.parse("2026-11-26T20:00:00Z"));
  });
});

describe("holidays and emergency data", () => {
  it("covers 2026-2030 with fixed and religious days", () => {
    for (const y of [2026, 2027, 2028, 2029, 2030]) {
      const h = holidaysFor(y, "2026-11-26T00:00:00.000Z");
      expect(h.items.some((i) => i.date === `${y}-11-15`)).toBe(true);
      expect(h.items.filter((i) => i.kind === "religious").length).toBe(2);
      expect(h.items.filter((i) => i.kind === "half-day").length).toBe(3);
    }
  });
  it("matches the confirmed 2026 dates and flags uncertainty for later years", () => {
    const h26 = holidaysFor(2026, "x").items;
    expect(h26.find((i) => i.nameTr.startsWith("Kurban Bayramı ("))?.date).toBe("2026-05-27");
    expect(h26.find((i) => i.nameTr.startsWith("Ramazan Bayramı ("))?.date).toBe("2026-03-20");
    const h27 = holidaysFor(2027, "x").items.find((i) => i.kind === "religious");
    expect(h27?.nameTr).toContain("±1 gün");
  });
  it("has verified emergency numbers", () => {
    const e = emergencyList("2026-11-26T00:00:00.000Z");
    const n = (k: string) => e.items.find((i) => i.key === k)?.number;
    expect([n("emergency"), n("police"), n("fire")]).toEqual(["112", "155", "199"]);
    for (const i of e.items) expect(i.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
