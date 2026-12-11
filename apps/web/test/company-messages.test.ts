import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import tr from "@/messages/tr.json";

describe("Company emailMissing fallback", () => {
  for (const [name, m] of [
    ["tr", tr],
    ["en", en],
  ] as const) {
    it(`${name}: about, advertise and contact all define emailMissing`, () => {
      const c = (m as unknown as { Company: Record<string, Record<string, unknown>> }).Company;
      for (const ns of ["about", "advertise", "contact"]) {
        const v = c[ns]?.emailMissing;
        expect(typeof v, `${name} Company.${ns}.emailMissing`).toBe("string");
        expect(String(v).length).toBeGreaterThan(10);
      }
    });
  }
});
