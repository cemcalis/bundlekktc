import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs without types
import { applyRules, ascii, buildRules, parseArgs, run, validate } from "./rename-brand.mjs";

const dirs: string[] = [];
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rename-brand-"));
  dirs.push(root);
  const w = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  w(
    "packages/shared/src/brand.ts",
    `export const brand = {
  name: "Ada",
  tagline_tr: "Adanın nabzı, cebinde.",
  tagline_en: "pulse",
  domain: "adahaber.example",
  slug: "ada-kktc",
  bundleId: "app.adakktc.mobile",
  socials: { x: "https://x.com/adahaber_example" },
} as const;
`,
  );
  w("apps/mobile/eas.json", `{"env":{"EXPO_PUBLIC_SITE_URL":"https://adahaber.example"}}`);
  w("apps/api/src/ua.ts", `export const UA = "AdaBot/0.1 (+https://adahaber.example/bot)";`);
  w("docs/legal/kunye.tr.md", "Ada’nın sahibi. Adanın nabzı. Adaptive @ada/shared ADA_TOKEN. Ada hakkında.");
  w("docs/research/x.md", "Ada stays here");
  w("apps/web/test/fixtures/a.json", `{"d":"adahaber.example"}`);
  return root;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const quiet = { log: () => {} };

describe("rename-brand", () => {
  it("parses arguments and validates input", () => {
    expect(parseArgs(["My App", "--domain", "a.example", "--dry-run"])).toEqual({
      name: "My App",
      flags: { domain: "a.example", "dry-run": true },
    });
    expect(() => parseArgs(["a", "b"])).toThrow();
    expect(() => parseArgs(["--nope"])).toThrow();
    expect(() => validate({ name: "A", domain: "a.example", slug: "a", bundleId: "a.b" })).toThrow();
    expect(() => validate({ name: 'Bad"Name', domain: "a.example", slug: "a", bundleId: "a.b" })).toThrow();
    expect(() => validate({ name: "Good", domain: "nodot", slug: "a", bundleId: "a.b" })).toThrow();
    expect(() =>
      validate({ name: "Good", domain: "a.example", slug: "Bad Slug", bundleId: "a.b" }),
    ).toThrow();
    expect(ascii("Kıbrıs Nabız")).toBe("kibrisnabiz");
  });

  it("replaces whole-word names only and keeps Turkish words, env prefixes and package names", () => {
    const rules = buildRules(
      { name: "Ada", domain: "adahaber.example", slug: "ada-kktc", bundleId: "app.adakktc.mobile" },
      { name: "Nova", domain: "nova.example", slug: "nova-kktc", bundleId: "app.nova.mobile" },
    );
    const { out } = applyRules("Ada’nın Adanın Adaptive @ada/shared ADA_X AdaBot adahaber.example", rules);
    expect(out).toBe("Nova’nın Adanın Adaptive @ada/shared ADA_X NovaBot nova.example");
  });

  it("dry run writes nothing; real run rewrites, is idempotent, skips research and fixtures", async () => {
    const root = fixture();
    const base = [
      "Nova",
      "--domain",
      "nova.example",
      "--bundle-id",
      "com.nova.app",
      "--skip-assets",
      "--root",
      root,
    ];
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
    const before = read("packages/shared/src/brand.ts");
    const dry = await run([...base, "--dry-run"], quiet);
    expect(dry.files.length).toBe(4);
    expect(read("packages/shared/src/brand.ts")).toBe(before);

    const real = await run(base, quiet);
    expect(real.files.sort()).toEqual(
      [
        "apps/api/src/ua.ts",
        "apps/mobile/eas.json",
        "docs/legal/kunye.tr.md",
        "packages/shared/src/brand.ts",
      ].sort(),
    );
    const brand = read("packages/shared/src/brand.ts");
    expect(brand).toContain('name: "Nova"');
    expect(brand).toContain('slug: "nova-kktc"');
    expect(brand).toContain('bundleId: "com.nova.app"');
    expect(brand).toContain("https://x.com/nova_example");
    expect(brand).toContain("Adanın nabzı");
    expect(read("apps/api/src/ua.ts")).toContain("NovaBot/0.1 (+https://nova.example/bot)");
    expect(read("docs/legal/kunye.tr.md")).toBe(
      "Nova’nın sahibi. Adanın nabzı. Adaptive @ada/shared ADA_TOKEN. Nova hakkında.",
    );
    expect(read("docs/research/x.md")).toBe("Ada stays here");
    expect(read("apps/web/test/fixtures/a.json")).toContain("adahaber.example");

    const again = await run(base, quiet);
    expect(again.files).toEqual([]);
  });

  it("derives placeholder domain, slug and bundle id when only a name is given", async () => {
    const root = fixture();
    const r = await run(["Kıbrıs Nabız", "--skip-assets", "--root", root], quiet);
    expect(r.next).toMatchObject({
      domain: "kibrisnabiz.example",
      slug: "kibrisnabiz-kktc",
      bundleId: "app.kibrisnabizkktc.mobile",
    });
  });
});
