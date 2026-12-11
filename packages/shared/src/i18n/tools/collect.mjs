// Collects every app-local string (web JSON + growth/parity TS, mobile registerDictionary sources) as {tr,en} pairs.
// Usage: node --import tsx packages/shared/src/i18n/tools/collect.mjs  -> .tmp/languages/source.json
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const out = join(root, ".tmp/languages");
mkdirSync(out, { recursive: true });

const flat = (o, p = "", acc = {}) => {
  for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? flat(v, `${p}${k}.`, acc) : (acc[p + k] = v);
  return acc;
};
const web = { tr: {}, en: {} };
for (const l of ["tr", "en"]) Object.assign(web[l], flat(JSON.parse(readFileSync(join(root, `apps/web/src/messages/${l}.json`), "utf8"))));
const w = (f) => import(pathToFileURL(join(root, "apps/web/src/features", f)).href);
const g = (await w("growth/messages.ts")).growthMessages;
const k = (await w("kisa/messages.ts")).parityMessages;
for (const l of ["tr", "en"]) {
  Object.assign(web[l], flat(g[l]), flat(k[l]));
}


// web copy modules (tr/en object pairs, string leaves only) and display names (keyed by English text)
const copy = {};
const cp = async (ns, f, trFn, enFn) => {
  const m = await w(f);
  const pick = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string"));
  copy[ns] = { tr: pick(trFn(m)), en: pick(enFn(m)) };
};
await cp("home", "home/copy.ts", (m) => m.getHomeCopy("tr"), (m) => m.getHomeCopy("en"));
await cp("catalog", "catalog/copy.ts", (m) => m.getCopy("tr"), (m) => m.getCopy("en"));
await cp("easy", "settings/easy-copy.ts", (m) => m.easyCopyTr, (m) => m.easyCopyEn);
{ // games: string leaves plus one nested level as "parent.child" keys (the overlay merge in games/i18n.ts reads both)
  const m = await w("games/i18n.ts");
  const flatten = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => typeof v === "string" ? [[k, v]] : v && typeof v === "object" ? Object.entries(v).filter(([, x]) => typeof x === "string").map(([k2, x]) => [`${k}.${k2}`, x]) : []));
  copy.games = { tr: flatten(m.gamesStrings("tr")), en: flatten(m.gamesStrings("en")) };
}
const sh = await import(pathToFileURL(join(root, "packages/shared/src/index.ts")).href);
const names = {};
const nm = (en, tr) => { if (en && en !== tr) names[en] = tr; };
for (const c of sh.CATEGORIES) nm(c.en, c.tr);
for (const r of Object.values(sh.REGION_LABELS)) nm(r.en, r.tr);
for (const t of sh.TOPIC_SEEDS ?? sh.TOPICS ?? []) if (t.kind === "theme") nm(t.en, t.tr);
const hol = JSON.parse(readFileSync(join(root, "apps/api/data/services/holidays.json"), "utf8"));
for (const h of hol.items ?? hol.holidays ?? []) { nm(h.nameEn, h.nameTr); if (h.uncertaintyDays > 0) nm(`${h.nameEn} (date may shift by ±1 day)`, `${h.nameTr} (tarih ±1 gün kayabilir)`); }
const em = JSON.parse(readFileSync(join(root, "apps/api/data/services/emergency.json"), "utf8"));
for (const x of em.items) nm(x.nameEn, x.nameTr);

// mobile: bundle each registering module with @/i18n stubbed, capture registerDictionary calls
const stub = join(out, "stub-i18n.mjs");
writeFileSync(
  stub,
  `export const registerDictionary=(l,e)=>{(globalThis.__reg??={})[l]={...(globalThis.__reg[l]??{}),...e}};export const useI18n=()=>({});`,
);
const m = join(root, "apps/mobile/src");
const entry = join(out, "mobile-entry.ts");
writeFileSync(
  entry,
  [
    "features/strings/index.ts",
    "features/settings/senior-strings.ts",
    "features/catalog/strings.ts",
    "features/feed/strings.ts",
    "features/growth/strings.ts",
    "features/briefing/strings.ts",
    "i18n/translator.ts",
  ]
    .map((f) => `import ${JSON.stringify(join(m, f))};`)
    .join("\n"),
);
const bundle = join(out, "mobile-bundle.mjs");
await build({
  entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile: bundle, logLevel: "error",
  alias: { "@/i18n": stub, "@": m },
  external: ["react", "react-native"],
  plugins: [{ name: "stub-i18n", setup(b) { b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: stub })); } }],
});
await import(pathToFileURL(bundle).href);
const reg = globalThis.__reg;
const { appTr } = await import(pathToFileURL(join(m, "i18n/app-tr.ts")).href);
const { appEn } = await import(pathToFileURL(join(m, "i18n/app-en.ts")).href);
const mobile = { tr: { ...appTr, ...reg.tr }, en: { ...appEn, ...reg.en } };
const { dictionaries } = await import(pathToFileURL(join(root, "packages/shared/src/index.ts")).href);
writeFileSync(join(out, "source.json"), JSON.stringify({ web, mobile, copy, names, shared: { tr: dictionaries.tr, en: dictionaries.en } }, null, 1));
writeFileSync(join(out, "shared-dicts.json"), JSON.stringify(dictionaries));
console.log("copy", Object.fromEntries(Object.entries(copy).map(([k, v]) => [k, Object.keys(v.en).length])), "names", Object.keys(names).length, "web", Object.keys(web.tr).length, Object.keys(web.en).length, "mobile", Object.keys(mobile.tr).length, Object.keys(mobile.en).length, "shared", Object.keys(dictionaries.tr).length);
