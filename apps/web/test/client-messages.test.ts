import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_NAMESPACES, pickMessages } from "../src/lib/client-messages";
import tr from "../src/messages/tr.json";

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

describe("client message paths", () => {
  it("pickMessages copies only the listed sub-trees", () => {
    const all = { A: { x: { y: 1 }, z: 2 }, B: { k: 3 } };
    expect(pickMessages(all, ["A.x", "B"])).toEqual({ A: { x: { y: 1 } }, B: { k: 3 } });
    expect(pickMessages(all, ["Nope.here"])).toEqual({});
  });

  it("covers every useTranslations() namespace used in a client component", () => {
    const covered = (ns: string) => CLIENT_NAMESPACES.some((c) => ns === c || ns.startsWith(`${c}.`));
    const missing: string[] = [];
    for (const file of walk(join(__dirname, "../src"))) {
      const src = readFileSync(file, "utf8");
      if (!/^["']use client["']/m.test(src.slice(0, 200))) continue;
      for (const m of src.matchAll(/useTranslations\(\s*"([A-Za-z.]+)"\s*\)/g)) {
        if (!covered(m[1] as string)) missing.push(`${file.split("/src/")[1]}: ${m[1]}`);
      }
      expect(/useTranslations\(\s*\)|useMessages\(/.test(src), `${file}: bare useTranslations()`).toBe(false);
    }
    expect(missing).toEqual([]);
  });

  it("listed sub-trees of the base catalogue exist (other namespaces are merged at runtime)", () => {
    const picked = pickMessages(tr as Record<string, unknown>, CLIENT_NAMESPACES);
    for (const p of CLIENT_NAMESPACES.filter((c) => c.includes(".") || c in (tr as object))) {
      let n: unknown = picked;
      for (const k of p.split(".")) n = (n as Record<string, unknown> | undefined)?.[k];
      expect(n, p).toBeDefined();
    }
  });
});
