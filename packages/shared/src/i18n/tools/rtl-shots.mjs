// RTL / language smoke screenshots of a running production web build (not part of `pnpm smoke`: needs Chrome + puppeteer-core).
//   WEB=http://127.0.0.1:5851 STORY=/haber/<slug> OUT=.tmp/languages/shots \
//   NODE_PATH=<dir with puppeteer-core> node packages/shared/src/i18n/tools/rtl-shots.mjs ar,fa light
// Writes <locale>-<m|d>-<home|story|settings|picker>-<theme>.png at 390 (m) and 1280 (d) and prints dir/lang/overflow per page.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(`${process.env.NODE_PATH ?? process.cwd()}/`);
const puppeteer = require("puppeteer-core");
const base = process.env.WEB ?? "http://127.0.0.1:5851";
const story = process.env.STORY ?? "/";
const out = process.env.OUT ?? ".tmp/languages/shots";
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(out, { recursive: true });
const [locales = "ar,fa", theme = "light"] = process.argv.slice(2);
const sizes = { m: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, d: { width: 1280, height: 900, deviceScaleFactor: 1 } };
const b = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--no-sandbox"] });
for (const l of locales.split(",")) for (const [sk, vp] of Object.entries(sizes)) {
  const p = await b.newPage();
  await p.setViewport(vp);
  await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
  await p.setCookie({ name: "ada-theme", value: theme, url: base });
  const pre = l === "tr" ? "" : `/${l}`;
  for (const [n, path] of [["home", `${pre}/`], ["story", `${pre}${story}`], ["settings", `${pre}/ayarlar`]]) {
    await p.goto(base + path, { waitUntil: "networkidle2", timeout: 60000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    await p.screenshot({ path: `${out}/${l}-${sk}-${n}-${theme}.png` });
    const m = await p.evaluate(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
    console.log(l, sk, n, JSON.stringify(m));
  }
  await p.goto(`${base}${pre}/`, { waitUntil: "networkidle2" }).catch(() => {});
  for (const bt of await p.$$('button[aria-haspopup="menu"]')) {
    const t = await bt.evaluate((e) => `${e.getAttribute("aria-label")}|${e.textContent}`);
    if (/dil|lang|sprache|язык|γλώσσα|langue|لغة|زبان/i.test(t)) { await bt.click(); break; }
  }
  await new Promise((r) => setTimeout(r, 500));
  await p.screenshot({ path: `${out}/${l}-${sk}-picker-${theme}.png` });
  await p.close();
}
await b.close();
