# sources-scale progress (2026-11-28)
Owner: sources-scale-engineer. Resumable notes.

## Done
- Probe harness (scratch, not in repo): per feed HTTP 200, parse, items, newest age, encoding/mojibake, images, robots.txt (AdaBot/*), homepage noai/tdm meta; 1 req/s per host.
- Catalog added: `apps/api/data/sources/{tr-general,tr-verticals,world,world-en}.json` (82 outlets (77 enabled, 5 disabled with reasons); 138 enabled feeds).
- Fixtures: `apps/api/test/fixtures/feeds/<id>--<label>.xml` (5 items each, CDATA capped), picked up by test/ingest/adapters.test.ts (count assertion relaxed to >= 179).
- Throughput: ingest default concurrency 4 -> 12 (per-host still serialized + 1 rps), env `ADA_INGEST_CONCURRENCY` for pipeline:once/verify-live.
- Docs: docs/research/sources-tr.md, docs/research/sources-world.md.

## Open
- CNN Türk pubDate is local time labelled GMT (+3 h): REQUESTS.md asks for a per-feed offset.
- Dead/blocked candidates (see research docs): İHA 403, DHA 404, Fanatik/Fotomaç/TRT Spor/Sporx, VOA Türkçe timeout, T24+Medyascope Cloudflare, Yeni Şafak/Posta empty.
