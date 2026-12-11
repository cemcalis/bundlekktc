import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORY_SLUGS, MAIN_DISTRICTS, TOPIC_SEEDS } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { catalogFile, packageFollows } from "../../src/modules/catalog/data";

const dir = join(__dirname, "../../data/sources");
const sourceIds = new Set(
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => (JSON.parse(readFileSync(join(dir, f), "utf8")) as { id: string }[]).map((s) => s.id)),
);
const topics = new Set(TOPIC_SEEDS.map((t) => t.slug));
const districts = new Set(MAIN_DISTRICTS.map((d) => d.id));
const cats = new Set<string>(CATEGORY_SLUGS);

describe("data/catalog/packages.json", () => {
  const ref = (kind: string, r: string) =>
    kind === "source"
      ? sourceIds.has(r)
      : kind === "topic"
        ? topics.has(r)
        : kind === "district"
          ? districts.has(r)
          : cats.has(r);

  it("has the required curated Turkish packages", () => {
    const names = catalogFile.packages.map((p) => p.tr);
    for (const n of [
      "Kıbrıs gündemi",
      "Ekonomi & TL/Sterlin",
      "Spor",
      "Teknoloji & AI",
      "Sağlık",
      "Eğitim & Üniversiteler",
      "Turizm",
      "Magazin",
      "Dünya",
      "Seçim",
    ])
      expect(names).toContain(n);
  });
  it("every package/interest/featured reference exists in the registry", () => {
    for (const p of catalogFile.packages)
      for (const f of packageFollows(p)) expect(ref(f.kind, f.ref), `${p.id}:${f.kind}:${f.ref}`).toBe(true);
    for (const i of catalogFile.interests)
      for (const f of i.follows) expect(ref(f.kind, f.ref), `${i.id}:${f.ref}`).toBe(true);
    for (const s of catalogFile.featuredSources) expect(sourceIds.has(s), s).toBe(true);
  });
  it("ids are unique, every package follows something and has texts in both languages", () => {
    const ids = catalogFile.packages.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(catalogFile.interests.map((i) => i.id)).size).toBe(catalogFile.interests.length);
    for (const p of catalogFile.packages) {
      expect(packageFollows(p).length, p.id).toBeGreaterThan(0);
      expect(p.descriptionTr.length).toBeGreaterThan(20);
      expect(p.descriptionEn.length).toBeGreaterThan(20);
    }
  });
});
