import { describe, expect, it } from "vitest";
import { inferDistrict, parseKtebList, rowToItem } from "../../src/modules/services/pharmacies";
import { fx } from "./helpers";

describe("KTEB duty list parser", () => {
  const { rows, year, month } = parseKtebList(fx("kteb-dplist.html"));
  it("parses month, year and rows", () => {
    expect(year).toBe(2026);
    expect(month).toBe(11);
    expect(rows.length).toBe(26);
    expect(rows[0]).toMatchObject({
      date: "2026-11-26",
      name: "SEV ECZANESİ",
      district: "lefkosa",
      phone: "(0392) 223 44 14",
    });
  });
  it("assigns districts with keyword, hours and grouping fallbacks", () => {
    const day = rows.filter((r) => r.date === "2026-11-26");
    const by = (d: string) => day.filter((r) => r.district === d).length;
    expect(by("lefkosa")).toBe(3);
    expect(by("girne")).toBe(3);
    expect(by("gazimagusa")).toBe(2);
    expect(by("guzelyurt")).toBe(1);
    expect(by("lefke")).toBe(1);
    expect(by("iskele")).toBe(3); // Avicenna (Iskele) + two Karpaz pharmacies (20:00 closing)
  });
  it("falls back to the previous row's district when the address has no keyword", () => {
    expect(
      inferDistrict("Hüseyin Durmuş Sok. 50/ A Dük.No:2 Larnaka Yolu", "08:00 - 00:00", "gazimagusa"),
    ).toBe("gazimagusa");
  });
  it("converts duty hours to UTC instants (midnight end rolls to next day)", () => {
    const item = rowToItem(rows[0] as (typeof rows)[number]);
    expect(item.from).toBe("2026-11-26T06:00:00.000Z"); // 08:00 +02:00
    expect(item.to).toBe("2026-11-26T22:00:00.000Z"); // 00:00 next day +02:00
  });
  it("throws when the page structure is unrecognised", () => {
    expect(() => parseKtebList("<html><body>nothing</body></html>")).toThrow();
  });
});
