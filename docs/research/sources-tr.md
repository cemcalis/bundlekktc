# Türkiye-region sources (verified 2026-11-28)
Method: real GET with `AdaBot/0.1` UA, 1 req/s per host; accepted only HTTP 200 + parses + >= 5 items + newest <= 72 h (slow verticals up to 30 d noted) + clean UTF-8 + robots.txt allowing the feed path for * / AdaBot + no noai/tdm meta. Terms of use were NOT read (`tosReviewed=false`, reuse `snippet+link`, AI off) - same standard as the KKTC baseline. Content-Signal / AI-bot disallows: none found site-wide on the enabled hosts.

45 enabled outlets, 91 enabled feeds. Files: `tr-general.json`, `tr-verticals.json`.

| id | outlet | kind | lang | weight | feeds | labels |
|---|---|---|---|---|---|---|
| aa | AA | agency | tr | 0.9 | 5 | Güncel, Ekonomi, Spor, Dünya, Bilim-Teknoloji |
| trt-haber | TRT Haber | tv | tr | 0.85 | 9 | Manşet, Son dakika, Ekonomi, Spor, Dünya, Bilim-Teknoloji, Yaşam, Sağlık, Kültür-Sanat |
| hurriyet | Hürriyet | newspaper | tr | 0.8 | 5 | Ana sayfa, Gündem, Ekonomi, Spor, Dünya |
| milliyet | Milliyet | newspaper | tr | 0.75 | 2 | Son dakika, Dünya |
| sabah | Sabah | newspaper | tr | 0.7 | 7 | Ana sayfa, Gündem, Ekonomi, Spor, Dünya, Magazin, Sağlık |
| haberturk | Habertürk | newspaper | tr | 0.8 | 8 | Ana akış, Gündem, Ekonomi, Spor, Teknoloji, Dünya, Magazin, Sağlık |
| sozcu | Sözcü | newspaper | tr | 0.75 | 6 | Son dakika, Gündem, Ekonomi, Spor, Dünya, Magazin |
| cumhuriyet | Cumhuriyet | newspaper | tr | 0.75 | 1 | Ana akış |
| bianet | bianet | portal | tr | 0.7 | 2 | Ana akış, BİA Mag |
| birgun | BirGün | newspaper | tr | 0.65 | 1 | Ana akış |
| ntv | NTV | tv | tr | 0.85 | 5 | Türkiye, Son dakika, Dünya, Teknoloji, Sağlık |
| cnn-turk | CNN Türk | tv | tr | 0.7 | 5 | Tüm haberler, Dünya, Ekonomi, Spor, Magazin |
| star | Star | newspaper | tr | 0.6 | 1 | Ana akış |
| vatan | Vatan | newspaper | tr | 0.55 | 1 | Gündem |
| evrensel | Evrensel | newspaper | tr | 0.6 | 1 | Ana akış |
| independent-turkce | Independent Türkçe | portal | tr | 0.65 | 1 | Ana akış |
| halk-tv | Halk TV | tv | tr | 0.65 | 1 | Ana akış |
| haberler-com | Haberler.com | portal | tr | 0.5 | 1 | Son dakika |
| mynet | Mynet | portal | tr | 0.5 | 1 | Son dakika |
| ensonhaber | Ensonhaber | portal | tr | 0.45 | 1 | Ana akış |
| diken | Diken | portal | tr | 0.55 | 1 | Ana akış |
| karar | Karar | newspaper | tr | 0.6 | 1 | Ana akış |
| aksam | Akşam | newspaper | tr | 0.5 | 1 | Ana akış |
| takvim | Takvim | newspaper | tr | 0.45 | 1 | Ana akış |
| internethaber | İnternet Haber | portal | tr | 0.5 | 1 | Ana akış |
| a-haber | A Haber | tv | tr | 0.55 | 1 | Ana akış |
| gzt | GZT | portal | tr | 0.45 | 1 | Ana akış |
| aa-en | AA English | agency | en | 0.8 | 2 | Türkiye, World |
| daily-sabah | Daily Sabah | newspaper | en | 0.55 | 2 | Türkiye, Business |
| bianet-en | bianet EN | portal | en | 0.65 | 1 | English |
| t24 | T24 | portal | tr | 0.7 | 0 (disabled) | Ana akış |
| medyascope | Medyascope | portal | tr | 0.65 | 0 (disabled) | Ana akış |
| hurriyet-kelebek | Kelebek | magazine | tr | 0.5 | 1 | Kelebek |
| bloomberg-ht | Bloomberg HT | tv | tr | 0.85 | 1 | Tüm haberler |
| ekonomim | Ekonomim | portal | tr | 0.7 | 1 | Ana akış |
| dunya-gazetesi | Dünya | newspaper | tr | 0.75 | 1 | Ana akış |
| a-spor | A Spor | tv | tr | 0.55 | 1 | Ana akış |
| ntv-spor | NTV Spor | tv | tr | 0.65 | 1 | Ana sayfa |
| shiftdelete | ShiftDelete | portal | tr | 0.55 | 1 | Ana akış |
| donanimhaber | DonanımHaber | portal | tr | 0.55 | 1 | Tüm haberler |
| evrim-agaci | Evrim Ağacı | magazine | tr | 0.6 | 1 | Ana akış |
| webtekno | Webtekno | portal | tr | 0.5 | 1 | Ana akış |
| chip-online | CHIP | magazine | tr | 0.55 | 1 | Ana akış |
| log | LOG | portal | tr | 0.5 | 1 | Ana akış |
| teknoblog | Teknoblog | blog | tr | 0.5 | 1 | Ana akış |
| egirisim | egirisim | portal | tr | 0.5 | 1 | Ana akış |
| mynet-magazin | Mynet Magazin | portal | tr | 0.4 | 1 | Son dakika |
| webrazzi | Webrazzi | portal | tr | 0.6 | 0 (disabled) | Ana akış |

## Rejected / disabled (with reason)
- T24, Medyascope: Cloudflare challenge on robots.txt (botChallenged; not bypassed). Disabled entries kept.
- Webrazzi: robots.txt `Disallow: /feed/` (forbidden). Disabled entry kept.
- İHA: HTTP 403 for bot UA. DHA: no working public RSS URL (404). TRT Spor, Teknopat, Bigpara: 403. Fanatik, Sporx, Mynet category feeds, Doviz, TV100, Tele1, Haber7, ANKA: 404.
- Fotomaç: feed answers but stale since 2025 (13,000 h). Yeni Şafak, Posta: valid RSS shell with zero items for our UA. Yeni Akit, Onedio, Megabayt: no parseable feed. Yeni Asır: connect failure.
- Hürriyet Teknoloji (71 h) / Magazin (126 h) / Seyahat, Sabah Teknoloji (190 h), NTV Ekonomi (741 h), Gazete Duvar (98 h): stale. CNN Türk Bilim-Teknoloji: empty. Investing TR: future timestamps.
- Sputnik Türkiye: reachable, deliberately not onboarded (Russian state outlet; editorial-quality floor).
- Milliyet Gündem/Ekonomi paths and Cumhuriyet /son_dakika.xml: redirect to other feeds (de-duplicated).

## Known quirk
CNN Türk labels Istanbul local time as GMT (+3 h). The normalizer clamps future dates to fetch time, so fresh CNN Türk items show "az önce" and others are 3 h too new. Request filed (REQUESTS.md).

## Adding a source (owner, one command)
```
pnpm --filter @ada/api sources:add https://example.com.tr [--dry]
```
Autodiscovers the feed (link rel=alternate, common paths, wp-json), validates (HTTP 200, parse, items, freshness, images, robots), prints a table and writes `apps/api/data/sources/user.json` (picked up on next boot/registry sync; or Admin > Kaynaklar). `--dry` only prints. New entries default to `snippet+link`, AI off.
