# Rehber: local services research (services-engineer, verified 2026-11-26)

All verdicts come from primary pages fetched on the verification date. Code: `apps/api/src/modules/services/`. Live check: `node scripts/verify-live-services.mjs` (9/9 PASS, output at the end).

## 1. Decisions at a glance

| Service | Primary | Fallback | Licence verdict (commercial OK?) | Cache TTL | Failure mode |
|---|---|---|---|---|---|
| Weather | MET Norway Locationforecast 2.0 compact | none (stale snapshot) | YES: CC BY 4.0 + NLOD, attribution required | `Expires` header clamped to 5-60 min; job every 30 min/district | stale snapshot + `stale:true`, 503 only if never fetched |
| FX | TCMB `today.xml` | ECB `eurofxref-daily.xml` (TRY cross; no buy/sell) | YES: TCMB public bulletin; ECB reference rates reusable with source mention | 15 min; job 15 min on weekdays 09-18 (3 h otherwise) | ECB fallback, then stale |
| Gold | gold-api.com XAU/USD spot x TCMB USD/TRY | none | YES: ToS section 9 "commercial use always permitted" | 10 min | stale, flagged indicative |
| Prayer | `adhan` (npm) computed locally, Diyanet "Turkey" method | n/a | YES (library MIT, no upstream) | on demand | cannot fail |
| Duty pharmacies | KTEB `https://kteb.org/lists/dplist/` (HTML table) | admin-entered table + link-out | UNCLEAR: no robots.txt (404), no terms page found, no licence. Treated as public notice; 2 fetches/day, attribution + link-out; ask KTEB for written permission before launch | 6 h; jobs 00:05, 06:00 + hourly check | empty list + `stale:true` + `sourceUrl` link-out; admin override wins |
| Holidays | static `data/services/holidays.json` | n/a | facts | static | n/a |
| Emergency | static `data/services/emergency.json` | n/a | facts | static | n/a |
| Outages / flights / ferries | link-out only (`/v1/services/links`) | n/a | links | static | empty list is a designed state |

Rejected: Open-Meteo (free tier is non-commercial per its terms; only acceptable as a documented dev fallback, NOT wired in), freegoldapi.com (long-run history file, not live), metals.live (dead).

## 2. Weather
- Endpoint: `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=..&lon=..` (4-decimal coordinates). UA = `AdaBot/0.1 (+https://adahaber.example/bot)`; replace with a real contact URL/mail before launch (MET requires it).
- Honors `Expires` (TTL) and sends `If-Modified-Since` from the stored `Last-Modified`; 304 extends the snapshot.
- Mapping: MET `symbol_code` (strip `_day/_night`) -> `clear, partly-cloudy, cloudy, fog, drizzle (light rain), rain, thunder, snow (snow+sleet), unknown`; Turkish labels in `weather.ts`.
- Hourly: next 48 hourly points; daily: 7 Europe/Nicosia local days (min/max of instants, symbol nearest 12:00). Feels-like = BoM apparent temperature.
- Gaps vs brief: UV index, precipitation amount, wind direction/gusts are not in the shared `WeatherSchema` (and not in MET `compact`); precip probability is not provided by MET (null). Requested in docs/REQUESTS.md.
- Attribution: "Hava durumu: MET Norway (CC BY 4.0)".

## 3. Prayer times
- Reference table: the KKTC Din Isleri authority site could not be reached (dib.gov.ct.tr, dinisleri.gov.ct.tr, dhd.gov.ct.tr: connection failed/404). Reference used instead: Diyanet's own published KKTC tables (ilce ids LEFKOSA 15158, GIRNE 15159, GAZI MAGOSA 15160, GUZELYURT 15155, ISKELE 15154, LEFKE 15153) read through the public mirror `ezanvakti.emushaf.net` of the Diyanet ezanvakti API. The claim in districts.json `_meta` ("KKTC table equals Diyanet LEFKE") could NOT be verified; Lefke and Lefkosa differ by 2-4 minutes, so we compute per district instead of one profile.
- Method: `CalculationMethod.Turkey()` (Fajr 18, Isha 17, adhan's built-in Diyanet adjustments dhuhr +5, asr +4, maghrib +7), `Madhab.Shafi`, coordinates from districts.json.
- Result for 2026-11-26, difference in minutes (adhan minus Diyanet), all 6 districts, every day of 2026-11-22..12-23 (32 days): range -1..+1 for imsak, gunes, ogle, ikindi, aksam, yatsi; median 0 (Lefkosa +1 for imsak/gunes/ogle/yatsi). No extra offsets needed. Offline test `prayer-holidays.test.ts` asserts <=1 min on 5 days x 6 districts from a trimmed fixture.
- Open item: compare against the KKTC authority's own printed imsakiye once its URL is known (a one-minute shift would be fixed with `p.adjustments`).
- Attribution: "Namaz vakitleri: Diyanet (Turkiye) yontemiyle hesaplanmistir".

## 4. Duty pharmacies
- Publisher: Kibris Turk Eczacilar Birligi (KTEB), `https://kteb.org/dp/?lang=tr` (page) and `/lists/dplist/?lang=tr` (server-rendered ASP.NET table: "NOBET GUNU / CALISMA SAATI / ECZANE ADI / ADRES / TELEFON NO", whole month, all regions, ~400 rows). Region/month filters are WebForms postbacks (viewstate), so we parse the default view and infer the district from the address (keywords), the closing hour (19:00/20:00 = Karpaz -> iskele) and the row grouping (rows are region-ordered per day). Known weakness: rows with no keyword inherit the previous row's district.
- Cadence: published per month; 2 fetches/day plus an hourly freshness check that is a no-op while the snapshot is valid. Next-month data appears only when KTEB switches the default view.
- Admin fallback: `POST /v1/admin/services/pharmacies` (bearer `ADA_ADMIN_TOKEN`, replaces one date's list); the admin module may mount its own route using `RehberService.setAdminPharmacies`.
- Attribution: "Nobetci eczaneler: Kibris Turk Eczacilar Birligi (kteb.org)". `verifiedAt` = last successful fetch.

## 5. Holidays and emergency
- `holidays.json` 2026-2030: fixed days (1 Jan, 23 Apr, 1 May, 19 May, 20 Jul, 1 Aug, 30 Aug, 29 Oct + 28 Oct half day, 15 Nov), Ramazan Bayrami (3 days) and Kurban Bayrami (4 days) each with a half-day arife. Religious dates computed from the Umm al-Qura calendar; the 2026 values (20 Mar, 27 May) match the observed 2026 holidays (Haber Kibris report of Kurban start on 27 May). 2027+ carry `uncertaintyDays: 1` and the name gets "(tarih +-1 gun degisebilir)". Confidence: high (confirmed/occurred), medium (20 Jul, 1 Aug: believed official but absent from the one KKTC list we could fetch), low (2028+). Mevlid Kandili removed from the list in 2013 (Resmi Gazete 15.02.2013 per Haber Kibris) and excluded. Cabinet-declared administrative leave is not included. No primary legal text (Resmi Tatiller ve Anma Gunleri Yasasi) was reachable; sources are KKTC press calendars + Wikipedia.
- `emergency.json` (verified 2026-11-26): 112 acil, 155 polis, 199 itfaiye, 156 narkotik (polis.gov.ct.tr), Kib-Tek +90 392 228 55 55 / 6000900 (kibtek.com/iletisim), KTEB +90 392 228 06 22, MFA +90 392 601 1800. 177/158 appear only in secondary sources and are excluded.

## 6. Outages, flights, ferries
Link-out only. Kib-Tek (`https://www.kibtek.com/`, RSS `/feed/`, robots allow), Ercan (`https://www.ercanairport.com/`, verified reachable). Ferry operator sites are marked `verified:false`. `/v1/services/links` also returns `outages.topicHint` (`kesinti` + keywords) for the feed classifier.

## 7. API (all GET, `/v1/services/...`, `?district=` default lefkosa)
`overview`, `weather`, `fx` (`?codes=all` adds JPY, CNY, RUB, ...), `gold`, `prayer` (`&date=`), `pharmacies` (`&date=`), `holidays` (`?year=`), `emergency`, `outages`, `links`. Payloads are validated against `packages/shared` contract schemas before sending. Headers: ETag, Last-Modified, `Cache-Control: public, max-age=N, s-maxage=N, stale-while-revalidate, stale-if-error`; stale payloads use `max-age=30`. Errors use `{error:{code,message}}` (503 `unavailable` when nothing was ever fetched). Overview returns `degraded: []` listing failed parts instead of failing.
Staleness rules: payload `stale=true` when the last refresh failed; FX also when the bulletin is older than 4 days; gold when spot is older than 6 h or FX is stale. `fetchedAt` is the last successful fetch; `source` carries the bulletin date. Gold is derived: gram = XAU/31.1035 x USDTRY; ceyrek/yarim/tam = 1.754/3.508/7.016 g x 0.916; published as `sell` only (no spread known, `buy` null).

## 8. Scheduler jobs (lib/scheduler; off in tests or `ADA_SERVICES_JOBS=0`)
`services:weather:<district>` x6 every 30 min (+jitter), `services:fx` every 15 min (refreshes FX + gold on weekdays 09-18 Nicosia, every 3 h otherwise), `services:pharmacies:daily` 00:05 and 06:00, `services:pharmacies:hourly`.

## 9. Failure modes tested offline
Upstream down with snapshot -> 200 + `stale:true`; without snapshot -> 503 envelope; TCMB down -> ECB; KTEB down -> empty list, stale, link-out; Expires-driven refresh + If-Modified-Since; 304 via ETag; SQLite snapshot round trip.

## 10. Live verification run (2026-11-26, `node scripts/verify-live-services.mjs`)
```
PASS  weather: MET Norway Locationforecast (Lefkosa)  -  90 entries, 20.1 C
PASS  fx: TCMB today.xml  -  bulletin 25.11.2026, USD 50.5531
PASS  fx fallback: ECB eurofxref-daily.xml has TRY  -  EUR/TRY 55.4163
PASS  gold: gold-api.com XAU spot  -  3564.70 USD/oz
PASS  pharmacies: KTEB duty list parses and covers today  -  408 rows, 13 on day 26
PASS  emergency: polis.gov.ct.tr lists 112/155/199
PASS  outages: kibtek.com reachable (link-out)
PASS  flights: ercanairport.com reachable (link-out)
PASS  prayer reference: Diyanet KKTC (Lefkosa) table via public mirror  -  32 days
SUMMARY: 9/9 passed
```
The API was also started on port 5731 with a temp `ADA_DB_PATH`, every route returned 200 against live upstreams, snapshots persisted in `service_snapshots`, and the server was stopped.
