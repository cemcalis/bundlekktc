# World sources (Turkish and English; verified 2026-11-28)
Same method and acceptance rules as sources-tr.md. Files: `world.json`, `world-en.json`. 32 enabled outlets, 47 enabled feeds.

Reuse: BBC, Guardian, NPR, Independent, Sky, Bloomberg are set to `link-only` (headline + link) because their RSS terms are understood to restrict feeds to personal/non-commercial use (not re-read); the owner should request written syndication permission before raising reuse or enabling AI.

| id | outlet | kind | lang | weight | feeds | labels |
|---|---|---|---|---|---|---|
| bbc-turkce | BBC Türkçe | tv | tr | 0.9 | 1 | Ana akış |
| dw-turkce | DW Türkçe | tv | tr | 0.8 | 1 | Ana akış |
| euronews-turkce | Euronews TR | tv | tr | 0.75 | 1 | Ana akış |
| bbc-news | BBC News | tv | en | 0.9 | 7 | Top stories, World, Technology, Business, Health, Entertainment, Science & Environment |
| bbc-sport | BBC Sport | tv | en | 0.8 | 1 | Sport |
| guardian | Guardian | newspaper | en | 0.85 | 6 | World, Technology, Business, Football, Science, Culture |
| npr | NPR | radio | en | 0.8 | 4 | News, World, Business, Technology |
| dw-en | DW News | tv | en | 0.8 | 1 | All |
| euronews-en | Euronews | tv | en | 0.75 | 2 | All, Business |
| al-jazeera-en | Al Jazeera | tv | en | 0.75 | 1 | All |
| france24-en | France 24 | tv | en | 0.75 | 1 | All |
| independent | Independent | newspaper | en | 0.7 | 1 | World |
| sky-news | Sky News | tv | en | 0.7 | 1 | World |
| abc-news-au | ABC News AU | tv | en | 0.65 | 1 | Top stories |
| cbs-news | CBS News | tv | en | 0.65 | 1 | World |
| politico-europe | Politico EU | newspaper | en | 0.6 | 1 | All |
| bloomberg | Bloomberg | newspaper | en | 0.8 | 1 | Markets |
| espn | ESPN | tv | en | 0.7 | 1 | Top news |
| sky-sports | Sky Sports | tv | en | 0.65 | 1 | News |
| the-verge | The Verge | magazine | en | 0.7 | 1 | All |
| techcrunch | TechCrunch | magazine | en | 0.65 | 1 | All |
| wired | WIRED | magazine | en | 0.7 | 1 | All |
| engadget | Engadget | magazine | en | 0.6 | 1 | All |
| cnet | CNET | magazine | en | 0.55 | 1 | News |
| techradar | TechRadar | magazine | en | 0.5 | 1 | All |
| gizmodo | Gizmodo | magazine | en | 0.55 | 1 | All |
| mit-technology-review | MIT Tech Review | magazine | en | 0.75 | 1 | All |
| nature | Nature | magazine | en | 0.8 | 1 | Latest |
| nasa | NASA | official | en | 0.75 | 1 | News |
| sciencedaily | ScienceDaily | portal | en | 0.55 | 1 | All |
| phys-org | Phys.org | portal | en | 0.5 | 1 | All |
| space-com | Space.com | magazine | en | 0.5 | 1 | All |
| ars-technica | Ars Technica | magazine | en | 0.75 | 0 (disabled) | All |
| new-scientist | New Scientist | magazine | en | 0.7 | 0 (disabled) | Home |

## Rejected / disabled
- Ars Technica: bot-challenge on robots.txt (disabled). New Scientist: `Disallow: /feed/` (disabled).
- Al Jazeera Türk: site closed (redirects to the English site). VOA Türkçe, DW English "world" sub-feed, Turkish Minute: connect timeouts. France 24 Türkçe, TRT World: 404.
- CNBC (robots rules unclear), IGN (robots 501), MarketWatch (403): not onboarded. Sky News Technology: stale (61 h).
- No images in feed (Euronews, DW, Al Jazeera, ESPN, Nature, TechCrunch...): `images.inFeed=false`; og:image stays off pending policy review.

## Adding a source (owner, one command)
```
pnpm --filter @ada/api sources:add https://example.com.tr [--dry]
```
Autodiscovers the feed (link rel=alternate, common paths, wp-json), validates (HTTP 200, parse, items, freshness, images, robots), prints a table and writes `apps/api/data/sources/user.json` (picked up on next boot/registry sync; or Admin > Kaynaklar). `--dry` only prints. New entries default to `snippet+link`, AI off.
