#!/usr/bin/env node
// Live verification of every Rehber upstream (Node ESM, built-in fetch only). Usage: node scripts/verify-live-services.mjs
const UA = "AdaBot/0.1 (+https://adahaber.example/bot)";
const results = [];
const todayNicosia = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Nicosia" }).format(new Date());

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20_000);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, signal: ctl.signal });
    return { status: r.status, headers: r.headers, text: await r.text() };
  } finally {
    clearTimeout(t);
  }
}
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
  } catch (e) {
    results.push({ name, ok: false, detail: String(e?.message ?? e) });
  }
}
const need = (c, msg) => {
  if (!c) throw new Error(msg);
};

await check("weather: MET Norway Locationforecast (Lefkosa)", async () => {
  const r = await get("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=35.1854&lon=33.361");
  need(r.status === 200, `HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  const ts = j.properties.timeseries;
  need(ts.length >= 48, `only ${ts.length} entries`);
  need(r.headers.get("expires"), "no Expires header");
  return `${ts.length} entries, ${ts[0].data.instant.details.air_temperature} C, expires ${r.headers.get("expires")}`;
});

await check("fx: TCMB today.xml", async () => {
  const r = await get("https://www.tcmb.gov.tr/kurlar/today.xml");
  need(r.status === 200, `HTTP ${r.status}`);
  const codes = ["USD", "EUR", "GBP", "CHF", "JPY", "CNY", "RUB"];
  for (const c of codes) need(r.text.includes(`Kod="${c}"`), `${c} missing`);
  const date = /Tarih="([\d.]+)"/.exec(r.text)?.[1];
  const usd = /Kod="USD"[\s\S]*?<ForexBuying>([\d.]+)</.exec(r.text)?.[1];
  return `bulletin ${date}, USD ${usd}`;
});

await check("fx fallback: ECB eurofxref-daily.xml has TRY", async () => {
  const r = await get("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml");
  need(r.status === 200, `HTTP ${r.status}`);
  const m = /currency='TRY' rate='([\d.]+)'/.exec(r.text);
  need(m, "TRY missing");
  return `EUR/TRY ${m[1]}`;
});

await check("gold: gold-api.com XAU spot", async () => {
  const r = await get("https://api.gold-api.com/price/XAU");
  need(r.status === 200, `HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  need(j.symbol === "XAU" && j.price > 0, "bad payload");
  return `${j.price} USD/oz at ${j.updatedAt}`;
});

await check("pharmacies: KTEB duty list parses and covers today", async () => {
  const r = await get("https://kteb.org/lists/dplist/?lang=tr");
  need(r.status === 200, `HTTP ${r.status}`);
  need(r.text.includes("NÖBETÇİ ECZANE LİSTESİ"), "list header missing");
  const rows = [...r.text.matchAll(/<tr>\s*<td[^>]*>\s*(\d{1,2})\s+[^\s<[]+\s*\[[^\]<]*\]\s*<\/td>/g)];
  need(rows.length > 100, `only ${rows.length} rows`);
  const day = Number(todayNicosia.slice(8));
  const today = rows.filter((x) => Number(x[1]) === day).length;
  need(today >= 8, `only ${today} pharmacies on day ${day}`);
  return `${rows.length} rows, ${today} on day ${day}`;
});

await check("emergency: polis.gov.ct.tr lists 112/155/199", async () => {
  const r = await get("https://www.polis.gov.ct.tr/");
  need(r.status === 200, `HTTP ${r.status}`);
  for (const n of ["tel:155", "tel:199", "tel:112"]) need(r.text.includes(n), `${n} missing`);
  return "112, 155, 199 present";
});

await check("outages: kibtek.com reachable (link-out)", async () => {
  const r = await get("https://www.kibtek.com/iletisim/");
  need(r.status === 200, `HTTP ${r.status}`);
  need(r.text.includes("228 55 55"), "switchboard number not found");
  return "switchboard 228 55 55 present";
});

await check("flights: ercanairport.com reachable (link-out)", async () => {
  const r = await get("https://www.ercanairport.com/");
  need(r.status === 200, `HTTP ${r.status}`);
  return `HTTP ${r.status}`;
});

await check("prayer reference: Diyanet KKTC (Lefkosa) table via public mirror", async () => {
  const r = await get("https://ezanvakti.emushaf.net/vakitler/15158");
  need(r.status === 200, `HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  need(Array.isArray(j) && j.length >= 28, "short table");
  return `${j.length} days, first ${j[0].MiladiTarihKisa} imsak ${j[0].Imsak}`;
});

let fail = 0;
for (const r of results) {
  if (!r.ok) fail++;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  -  ${r.detail}`);
}
console.log(`\nSUMMARY: ${results.length - fail}/${results.length} passed${fail ? `, ${fail} FAILED` : ""}`);
process.exit(fail ? 1 : 0);
