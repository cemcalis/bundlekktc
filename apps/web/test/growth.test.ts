import { describe, expect, it } from "vitest";
import { growthEn, growthTr } from "../src/features/growth/messages";
import { surfaceOf } from "../src/features/growth/surface";

const keys = (o: object, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && v ? keys(v, `${p}${k}.`) : [`${p}${k}`]));

describe("growth messages", () => {
  it("tr and en have exactly the same keys, none empty", () => {
    expect(keys(growthEn).sort()).toEqual(keys(growthTr).sort());
    for (const m of [growthTr, growthEn]) for (const k of keys(m)) expect(k).toBeTruthy();
  });
  it("no pressure words in the prompts (copy rules)", () => {
    const text = JSON.stringify([growthTr.Growth.account, growthTr.Growth.widget, growthEn.Growth.account]).toLowerCase();
    for (const bad of ["acele", "son şans", "kaçırma", "hurry", "last chance", "don't miss", "only today"]) expect(text).not.toContain(bad);
  });
});

describe("surfaceOf", () => {
  it.each([
    ["/", "home"],
    ["/haber/muhtar-secimi-ab12cd34", "story"],
    ["/gundem/muhtar-secimi-ab12cd34", "story"],
    ["/gundem", "feed"],
    ["/konu/ekonomi", "feed"],
    ["/kaydedilenler", "saved"],
    ["/arama", "search"],
    ["/ayarlar", "settings"],
    ["/ayarlar/hesap", "settings"],
    ["/gizlilik", "legal"],
    ["/kvkk-aydinlatma", "legal"],
    ["/kisa", "immersive"],
    ["/admin/login", "admin"],
    ["/gunun-ozeti", "digest"],
    ["/rehber", "other"],
  ])("%s -> %s", (path, surface) => {
    expect(surfaceOf(path)).toBe(surface);
  });
});
