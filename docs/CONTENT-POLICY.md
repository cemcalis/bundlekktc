# Ada — Content Policy (operational)

> Operational rules for what Ada ingests, shows, summarizes, pushes and posts. Derived from `docs/BRIEF.md` §5 and `docs/research/legal-compliance.md`. Not legal advice; counsel review pending (see research doc §8). Owner: editorial lead (EDIT). Last updated 2026-11-25. Rules marked **[HARD]** must be enforced in code (not just by convention); **[PROCESS]** are human procedures.

## 0. Principles

1. Ada links to publishers; it does not replace them. Show the minimum needed to help a reader decide to click.
2. Never full article text. Never copy a publisher's photo to a social platform without written permission.
3. AI is labeled, grounded and humble. When evidence is thin, say nothing.
4. Neutral and attributed in political matters. Careful and kind in human matters.
5. A publisher who asks gets an answer in 24 hours.

## 1. Definitions

- **Item**: one article from one source. **Story**: cluster of items about one event.
- **Excerpt**: plain text taken from the feed's description/summary field, sanitized, truncated.
- **AI text**: neutral headline, summary, why-it-matters, key points, translation, digest script, Ask answers.
- **Autopost**: any publication to Instagram/Facebook/WhatsApp/web push/mobile push without per-item human approval.

## 2. Source onboarding criteria

A source may be set `enabled: true` only when **all** are true (record each in the source JSON `license`/`verified` blocks and the onboarding log):

1. **Identity**: real publisher with a named owner/contact (künye or about page). No anonymous content farms. Record `owner`, `contactEmail` if public.
2. **Feed is intended for syndication**: RSS/Atom/JSON feed or wp-json published by the site; or an official press/API endpoint. No scraping of pages behind login, paywalls or anti-bot walls. `html` adapters only when robots.txt allows the list page and no ToS clause forbids it.
3. **robots.txt reviewed** [HARD]: feed URL and any page we fetch are not disallowed for `AdaBot` or `*`. Store `robotsCheckedAt`.
4. **ToS reviewed** (`tosReviewed: true`, date): no explicit ban on aggregation or automated access. If a ban exists, the source needs written permission or stays disabled.
5. **AI/TDM signals** checked: `tdm-reservation`, `tdmrep.json`, `noai`/`noimageai`, `nosnippet`, `max-snippet`, `max-image-preview`. Set flags accordingly (see §3, §4, §5). A reservation sets `aiProcessing=false`.
6. **Verified feed** (BRIEF §12): HTTP 200, parseable, at least 5 items, correct Turkish decoding.
7. **Editorial quality floor**: not primarily clickbait, hate, adult, gambling/betting or unlicensed-streaming promotion, health misinformation, or fabricated news. Government/municipality/university/NGO sources are fine; they are labeled by `kind`.
8. **Reuse level** set in `license.reuse`: one of
   - `link-only` (headline + link),
   - `snippet+link` (default; excerpt allowed),
   - `snippet+ai+link` (AI text allowed),
   - `snippet+ai+social` (AI text and Ada-made social cards may name the source; images on cards only with `socialImages: true` after written permission).
   Default for new sources is `snippet+link` until reviewed; AI is enabled per source after the review in step 5.
9. **Image policy** per source: `images.proxy` (true only if images come from the feed itself), `images.ogImage` (default false), `images.social` (default false).
10. **Review record**: reviewer, date, notes. Re-review every 6 months and on any complaint.

Automatic disable [HARD]: robots.txt starts disallowing; HTTP 403/410 for 3 consecutive days; publisher request; two upheld takedown complaints in 30 days; feed content changes to non-news.

## 3. Display and snippet limits [HARD]

| Element | Rule |
|---|---|
| Headline | Original headline stored verbatim and always reachable (tap "Orijinal başlık"). Neutral AI headline shown only if `aiProcessing` allowed and passes the checks in §5. |
| Excerpt | Plain text, HTML stripped, **at most 300 characters** after sanitization (hard cap); **default display 180 characters**, cut at a word boundary with "…". Source must be the feed's description field. Never the first N characters of a scraped article body. If source has `nosnippet` or `link-only`: headline only. If `max-snippet:N` is declared: use `min(N, 300)`. |
| Full text | Never stored or displayed. No reader-mode that renders publisher body text. "Reader mode" shows the Ada card (headline, excerpt, AI summary, sources) or opens the publisher page in an in-app browser. |
| Attribution | Source name (and logo if allowed) + author if the feed gives one + publication time + **"Haberin orijinalini oku"** button on every card, story page and share preview. |
| Links | Open the publisher URL; keep UTM-free for publisher links (no tracking parameters appended to publisher URLs except where the publisher asks for them). |
| Caching | Excerpts and metadata refreshed from the feed; deleted/updated by publisher → we follow on next fetch (max 60 minutes); items older than 90 days are deleted from search and storage unless bookmarked by the reader; bookmarks keep the snippet only. |
| Quotation accuracy | Never alter a quote inside an excerpt. |

## 4. Images and thumbnails

1. **Proxy only, never hotlink** in the web/mobile clients: signed, HMAC, allowlisted hosts (BRIEF §6). Reader IP and user agent never reach publishers through images.
2. Only images **from the feed itself** (enclosure, `media:content`, `media:thumbnail`, wp-json featured media) and only when `images.proxy=true` and `reuse` is `snippet+link` or higher. `og:image` only with `images.ogImage=true` and an allowing robots.txt/page meta. [HARD]
3. Resize to a maximum edge of 800 px, WebP/AVIF, strip EXIF GPS, keep photographer/agency credit when the feed supplies it; cache TTL 72 hours; purge on takedown [HARD].
4. No image when `max-image-preview:none` or `noimageindex` or image policy false: use source logo or neutral placeholder.
5. **Social cards (Instagram/Facebook/WhatsApp/OG)**: typographic/branded by default, no publisher photo. A publisher photo may appear only if the source has `socialImages: true` with permission on file [HARD]. OG previews for Ada story pages follow the same rule.
6. Never use images of identifiable minors, victims, or the dead from news sources on cards (see §6).
7. AI-generated imagery: not used for news depictions in v1. Brand illustrations are labeled decorative only.

## 5. AI rules [HARD]

1. **Inputs**: headline + excerpt + source names + times only. No article body, no user data, no device identifiers.
2. **Labels**: every AI element is marked "AI özeti"/"AI başlık"; the explainer states it was generated only from headlines and excerpts and may contain errors; source count and links always visible.
3. **Grounding**: every number, date, proper noun and organization in the output must appear in the inputs (diacritic-folded comparison). Claims are attributed ("X'e göre"). No speculation, no causes, no predictions, no opinions, no loaded terms (§7).
4. **Overlap filter**: no run of 8 or more consecutive words copied from any input excerpt; summary at most 60 words; key points at most 5 items of at most 18 words.
5. **Refusal**: if the story has one source with an excerpt under 120 characters, or the inputs conflict materially, return no AI text (show extractive excerpt). Phrase for UI: "Bu haber için yeterli bilgi yok."
6. **Neutral headline**: may remove clickbait, capitalization and sensational adjectives; must keep the subject, attribution and all facts; must not add new facts; must not turn a claim into a fact. Original headline toggle always available.
7. **Per-source gate**: `aiProcessing=false` for sources with reservations or `link-only`. Items from such sources never go to the LLM.
8. **Topic gate**: no AI text for sensitive classes marked "extractive-only" in §6, and for political items in election mode (§9).
9. **Translation (EN→TR)**: label "AI çevirisi"; link to the original; no translation of full text, only headline/excerpt.
10. **Ask the news ("Haberlere Sor")**: answers only from Ada's stored headlines/excerpts, always cites sources, refuses on thin evidence, no legal/medical/financial advice, no personal-data processing; first-use consent sheet before any user text is sent to the provider; a "Bildir" button; question logs kept 30 days, not linked to the device token. Not offered on WhatsApp (Meta's general-purpose chatbot ban, research doc §4.3).
11. **Failure behavior**: any gate failure falls back to the extractive snippet; never publish partially checked AI text.
12. **Reports**: "Hatalı mı?" on every AI element. Three reports or one editor flag reverts the item to extractive and queues review (§8).

## 6. Sensitive content handling

| Class | Display | Push | Social autopost | AI text | Human review |
|---|---|---|---|---|---|
| Graphic violence, accident scenes, war imagery | Label "Hassas içerik", image hidden behind tap | Never | Never | Extractive only | Yes |
| Sexual content, sexual offences | Headline and excerpt only; no victim details | Never | Never | Extractive only | Yes |
| Minors (as victims, suspects, in custody) | No names, no photos; initials only if source uses them | Never | Never | Extractive only | Yes |
| Suicide / self-harm | No method, location or note details; no sensational headline; show a support line using only verified local numbers `{{KKTC_HELPLINE_VERIFIED}}` | Never | Never | Extractive only; no AI "why it matters" | Yes |
| Obituaries, deaths of private individuals | Neutral, no speculation on cause | Never | Never | None | Yes |
| Crime involving private persons (suspects, victims) | Attribute to police/court/source; presumption of innocence wording; no full names unless the source's own official release | Never | Never | Extractive only | Yes |
| Public-figure crime and corruption allegations | Attribution mandatory ("iddia", "açıkladı"), both sides if available | Only for confirmed official statements | Review required | Extractive or attributed summary only | Yes |
| Health claims, outbreaks, medicines | Official sources preferred; no medical advice | Only official health authority alerts | Review required | Extractive only for outbreaks | Yes |
| National security, public order events | Wire/official sources only for breaking | Only multi-source confirmed | Review required | Extractive only during first 60 minutes | Yes |
| Disasters, emergencies | Official authority sources first (verified numbers in `Rehber`) | Yes if official or 2+ credible sources | Review required | Extractive first, summary after 2+ sources | Yes |
| Elections and referenda | See §9 | See §9 | Never for candidates/parties | See §9 | Yes |
| Religion, ethnic or identity conflict | Attribution, no inflammatory framing | Never | Never | Extractive only | Yes |
| Gambling, betting, adult promotion | Not ingested | No | No | No | n/a |

Classification: keyword + classifier flags (high recall), always erring toward "sensitive" and to human review. Published items can be re-classified retroactively.

## 7. Neutrality rules (KKTC and Türkiye context)

1. Use official names and the names a source uses for itself ("KKTC", "Kıbrıs Türk", "Türkiye") when attributing; the AI's own voice stays descriptive and symmetric.
2. **Contested terms** (editor-maintained glossary at `apps/api/data/policy/contested-terms.json` once the architect creates the folder): terms such as characterizations of the 1974 events, recognition language, "işgal/barış harekâtı"-type labels, labels for political entities and officials. The AI must not use them in its own voice; if a source uses them, quote and attribute (`X'e göre`, `X'in ifadesiyle`).
3. No endorsements of parties, candidates, leaders or foreign states. No adjectives of praise or blame.
4. Claims are attributed to the person or body making them; allegations are not stated as facts.
5. When a cluster has conflicting accounts, show them side by side; the summary names both, or declines to summarize.
6. Never add historical or political context the sources did not supply.
7. Equal treatment across parties: the same gates and wording apply to every party, government and opposition.
8. Polls and predictions: only with publisher, method, sample and date, attributed; never in AI headlines.

## 8. Corrections, complaints and right of reply

| Event | Action | Target |
|---|---|---|
| User reports AI error | Verify against the cited sources; fix or revert to extractive; if meaning changed, mark "Düzeltildi" with timestamp | 4 hours (daytime), 12 hours otherwise |
| Editor finds AI error | Revert immediately, correct, log | Immediately |
| Publisher disputes a summary | Treat as takedown for AI text on that item (revert to extractive) while reviewing | 24 hours |
| Publisher corrects their article | We refresh from the feed; remove stale excerpt if the feed still shows the old text | Next fetch (max 60 min) |
| Right-of-reply / correction request from a named person or entity | Acknowledge, review, publish the reply or correction link beside the item, or remove the Ada-authored text | Ack 24 hours, decision 72 hours |
| Defamation or personality-rights complaint | Immediate hold on the item, legal contact, remove Ada-authored text, escalate to counsel | 24 hours |

All corrections are recorded in the `corrections` log (item id, what changed, who, when, reason) and summarized on `/duzeltmeler` (public corrections page; the page is a P1 item).

## 9. Election and referendum mode

Trigger: `ADA_ELECTION_MODE=1`, set by EDIT. The KKTC parliamentary and local elections are reported for **6 December 2026** (confirm with the Yüksek Seçim Kurulu); the mode runs from the campaign period until official results are final.

1. Political items (party, candidate, campaign, vote): **extractive only**, no AI rewrite, no "why it matters", no Ask answers on electoral outcomes (answers refuse with a pointer to official sources).
2. **No push and no autopost** about parties/candidates. Allowed: official results from the electoral authority, voting logistics (opening hours, polling-place lookup links), official announcements.
3. No statement of who is winning before official counts; results only from the electoral authority or agencies, with source and timestamp. Exit/opinion polls only with publisher, method, date and any legal restriction checked first.
4. Counsel must confirm KKTC election-period publication and poll rules before launch (research doc §8); until then be conservative.
5. A visible banner on political pages: "Seçim dönemi: bu haberler yalnızca kaynaklarından özetlenir."
6. Rollback: unset the flag after results are final and the election board's objection period is over.

## 10. Auto-posting exclusions (Instagram, Facebook, WhatsApp, push)

Never autopost, and never push, items that are: in any §6 class marked "Never"; from sources without `snippet+ai+social`; about named private individuals; from `link-only` sources; unverified single-source breaking items; election/party items (§9); items with open complaints or flags; items older than 12 hours (except weekly recaps).
Autopost only after: neutral headline and caption pass the AI gates; source named in the caption; link to Ada story page; `ADA_DRY_RUN_SOCIAL` off and Meta approvals in place; and for sensitive/political-adjacent content, per-item human approval in the approval queue.
Instagram originality: each post must carry Ada-made value (neutral headline, multi-source context, services/Rehber card, explainer). At most 60% of posts in any 30-day window may be single-item headline cards. No publisher photos. Do not post more than the platform limit (Instagram API: 50 per 24 hours; recommended ≤ 8 per day).
WhatsApp: only to opted-in subscribers with a clear opt-out; template messages; no sponsor content; no AI chat bot.
Push: breaking only when confirmed by 2+ credible sources or an official source; max 3 breaking pushes per day per device; quiet hours respected; never include sensitive personal data in the payload.

## 11. Takedown and opt-out (24-hour SLA) [PROCESS + HARD]

Channels: `/yayinci-basvuru` (form), `{{PUBLISHER_EMAIL}}`, `/icerik-kaldirma-ve-telif`, `AdaBot` robots token, postal address on the künye.
Clock starts when a request reaches any channel (UTC timestamp stored). Verification of the requester (domain e-mail or proof of authority) must not delay the interim measure.

| Stage | Target |
|---|---|
| Acknowledge receipt | 4 hours (business hours), 12 hours otherwise |
| **Interim measure**: item hidden, or source paused, plus image cache purged | **within 24 hours of receipt** (usually within 2 hours: admin "disable source + purge items") |
| Substantive decision (restore, narrow, or permanently remove) | 5 business days |
| Written reply to requester | with the decision |
| Counter-notice from affected source or user | reviewed within 5 business days |

Publisher choices: (a) remove my source entirely; (b) headline + link only; (c) no AI processing; (d) no images; (e) no social use; (f) a change of snippet length. Each maps to source flags (§2). Rights holders with a court or authority order (5651, FSEK): follow the order immediately, then notify counsel. Repeat infringers do not exist on our side (no UGC); repeated complaints trigger a source re-review (§2).
Metrics reported monthly: number of requests, median time to interim measure, number of removed sources.

## 12. Accountability

- Every moderation action logged (who, when, what, why) and kept 5 years.
- Weekly review: reports, false positives, per-source complaint counts.
- Monthly: robots/TDM recheck; source re-review where flagged.
- Quarterly: policy review with counsel; update contested-terms glossary and sensitive keyword lists.
- Public: `/yayinci-basvuru`, `/icerik-kaldirma-ve-telif`, `/duzeltmeler`, künye.

## 13. Implementation notes for engineers

- Add per-source fields: `license.reuse` (enum above), `license.aiProcessing`, `images.proxy`, `images.ogImage`, `images.social`, `license.socialImages`, `robotsCheckedAt`, `tosReviewedAt` (request logged in `docs/REQUESTS.md`).
- Central policy module in API (`content-policy`): `clampExcerpt()`, `canUseImage()`, `canAutopost()`, `aiAllowed()`, `isSensitive()`; unit tests with fixtures for each rule; admin shows reasons when a rule blocks an action.
- Takedown endpoint stores timestamp, requester, scope, outcome; admin dashboard shows time remaining against the 24 h SLA.
