# Ada — Legal & Compliance Research

> **Status:** research and guidance, not legal advice. Prepared 2026-11-25 by the legal-and-compliance researcher agent (not a lawyer). Everything below must be reviewed by a licensed lawyer in Türkiye **and** one in KKTC before launch. Draft legal texts live in `docs/legal/`; operational rules in `docs/CONTENT-POLICY.md`.
> **Verification tags used throughout:** **[V]** = read from a primary or authoritative page in this session; **[S]** = secondary source only (law-firm blog, news, vendor blog, search summary); **[K]** = background knowledge, not re-verified today; **[U]** = could not verify, treat as open question. Where a statute number or a threshold matters, check the Resmî Gazete / mevzuat text before relying on it.

---

## 0. Executive summary (read this first)

1. **Ada is a content provider (içerik sağlayıcı), not a neutral host.** Headlines, excerpts, AI summaries and "neutral" rewritten headlines are content Ada selects and republishes. Under Law 5651 art. 4(1) the content provider is responsible for everything it makes available **[V: art. 4 text via search result]**; the link-only carve-out in art. 4(2) will not cover our own AI text. Plan for full publisher-grade responsibility: künye, 24-hour takedown, correction process, careful AI.
2. **Copyright risk is manageable and concentrated in three places:** (a) thumbnails/images, especially when re-published inside Instagram/Facebook cards; (b) excerpts that copy a publisher's lede; (c) AI summaries that paraphrase too closely. Mitigations are in §1.6 and `CONTENT-POLICY.md` (hard caps, no full text, no publisher photos on social cards by default, n-gram overlap check on AI output, source-level license flags, 24 h opt-out).
3. **Turkish law has no US-style open-ended fair use.** FSEK 5846 has closed exceptions (quotation art. 35, press content art. 36, news art. 37) **[V: WIPO Lex English text via fetch; the text on WIPO may lag amendments — confirm on mevzuat.gov.tr]**. Do not rely on "Google does it" or on US fair-use cases; use them only as persuasive background.
4. **The KKTC election is on 6 December 2026, 11 days from today [S: news reports; confirm with YSK].** Election-period handling (§5.5, `CONTENT-POLICY.md` §9) must be live before any public launch or social autopost. If it cannot be, launch after the election or ship with politics autopost and AI rewriting of political items disabled.
5. **Data protection: build to the strictest common denominator** (KVKK 6698 + GDPR-style + KKTC Law 89/2007 **[S]**). A "device token" or push token is a pseudonymous identifier and therefore personal data for legal purposes, even though the UX is "anonymous". Our texts say "no account, no name/e-mail/phone", never "we collect no personal data".
6. **Apple guideline 5.1.2(i) (Nov 2025 text) requires explicit permission before sharing personal data with third-party AI [V].** "Haberlere Sor" sends a user-typed question to Anthropic, so a first-use consent sheet is required. Summaries built only from headlines/excerpts contain no user data.
7. **App Store risk: guideline 4.2.2 lists "content aggregators or a collection of links" among things that are not enough on their own [V].** Ada must demonstrate native value (offline, push, personalization, audio, Rehber services hub) in the review notes and screenshots.
8. **Google Play news policy [V]:** a News & Magazine **declaration** in Play Console is mandatory (required since 27 Aug 2025; reminders said non-declaring apps would be removed), contact details must be on a **URL that is also reachable in the app** (social media links do not count), every item must show its source, and aggregators "including those that use AI" are in scope.
9. **Instagram (30 Apr 2026) stopped recommending accounts that mainly post unoriginal content; credit alone or superficial edits do not make content original [S: TechCrunch/tubefilter summaries].** Our autopilot must post material that is materially Ada's own (neutral headline, multi-source context, local explainer, services cards), not reposts of publisher images.
10. **Brand:** "Ada" is a very common word. A TÜRKPATENT/TMview search, an App Store check (an app named "ADA - North Cyprus Assistant" already exists in the Turkish store **[V: iTunes search, 2026-11-25]**) and domain checks (adahaber.com and adahaber.net are already registered **[V: RDAP]**) show it is crowded. Treat "Ada" as a working name; keep `brand.ts` config-driven and do not commit to store listings or a trademark filing until clearance is done. Never use the "Bundle" name, logo, copy or layouts.

---

## 1. News aggregation and copyright

### 1.1 What the law says (Türkiye, KKTC, EU, US)

**Türkiye — FSEK 5846 (Fikir ve Sanat Eserleri Kanunu).**
- Economic rights relevant to us: reproduction (art. 22), distribution (23), performance (24), communication to the public by wire/wireless means (art. 25: *umuma iletim*) **[V: WIPO Lex text]**. Showing a thumbnail or excerpt on Ada's site/app and on social platforms is reproduction + communication to the public unless an exception or license applies.
- Exceptions: **art. 35** quotation (*iktibas*; must be identifiable, source named) ; **art. 36** press content (*gazete münderecatı*): daily news and reports already published by press or radio may be freely quoted; articles on social, political or economic daily topics may be reused **unless the right of quotation is expressly reserved**, and even then short press summaries may be published; the source (paper/magazine/agency) and the author's name must be stated; **art. 37** news reporting (parts of works captured in connection with daily events, within the scope of reporting, not harming the rightholder's legal interests or normal exploitation) **[V: WIPO English text, summarized; confirm exact wording and current amendments on mevzuat.gov.tr — the official page could not be machine-read today]**.
- Practical reading (for counsel to confirm): art. 36 is the most favourable hook for a headline + short summary service: (1) it expressly permits press summaries even where quotation is reserved, (2) it conditions use on naming source and author. It does **not** obviously cover photographs, and the "normal exploitation / legitimate interests" test in art. 37 is where aggregators are attacked. Therefore Ada stores headline + short excerpt + attribution + link and treats images separately.
- Sanctions: art. 71 criminal liability for unauthorized reproduction/distribution/communication to the public (reported range 1 to 5 years or judicial fine); prosecution on complaint (art. 75); plus civil remedies (art. 66 ff., **[K]**) **[V for 71/75 via WIPO summary]**.
- Facts/news items as such are generally not protected "eser"; headlines and short snippets are protected only if they reach the originality threshold (academic commentary in the search results says news content protection is limited and falls back on unfair-competition rules (TTK/TBK) **[S]**). Unfair competition (TTK arts. 54-55) is a second front if we free-ride on a publisher's investment **[K]**.
- **Press publishers' right:** I found no enacted Turkish equivalent of EU Directive 2019/790 art. 15 **[U — not verified; ask counsel]**. A Turkish Competition Authority (Rekabet Kurumu) news-specific decision against Google was **not** found: the 2021 296 million TL fine concerned local search/hotel price comparison, not news **[V: search results; I corrected my own initial premise]**.

**KKTC.** KKTC has its own copyright statute (Fikir ve Sanat Eserleri law) and a Tescil/registrar framework. **I could not retrieve the text, number or amendments in this session [U].** Do not assume it mirrors FSEK. Action: KKTC counsel to confirm (a) quotation/press exceptions, (b) criminal vs civil enforcement venue, (c) whether Turkish court orders are recognized (they are not automatically; KKTC is outside Turkish court territory but Turkish access-blocking reaches sites accessible from Türkiye, see §2.3).

**EU (persuasive; also relevant because EU/UK residents and students use the app).**
- DSM Directive 2019/790 **art. 15** press publishers' right: covers online use of press publications by information society service providers; **excludes hyperlinking, individual words and "very short extracts"**; "very short extracts" is undefined and Member States diverged (Lithuania reportedly set 125 characters) **[V: Kluwer / Essex / Garrigues secondary summaries; confirm on EUR-Lex]**. Recital 58 urges strict interpretation (extract must not replace the publication) **[S]**.
- **Art. 4** TDM exception with rightholder opt-out "in an appropriate manner, such as machine-readable means" for content online; no universally recognized protocol yet **[V: legislation.gov.uk copy of art. 4; commentary S]**.
- CJEU line on links: *Svensson* (C-466/12, hyperlinks to freely available works are not a new communication), *GS Media* (C-160/15, knowledge presumption for for-profit linking to unlawful sources), *VG Bild-Kunst* (C-392/19, framing with circumvented protection) **[K]**. Takeaway: link out freely; do not embed publisher content in ways that bypass their controls.
- *Infopaq* (C-5/08): an 11-word extract can be protected if it expresses the author's own intellectual creation **[K]**. This is the reason for our conservative excerpt rules.

**US (persuasive only).**
- *AP v. Meltwater* (S.D.N.Y., 21 Mar 2013): a paid news-clipping service that copied ledes and excerpts lost on fair use; purpose factor slightly favoured fair use, amount and copying of ledes weighed strongly against **[V: copyright.gov summary / Steptoe / RCFP via search]**. Closest US analogue to a commercial aggregator: **do not copy ledes**.
- *Perfect 10 v. Amazon* (9th Cir. 2007) and *Kelly v. Arriba Soft*: low-resolution thumbnails in a search engine can be transformative fair use **[K; Meltwater court discussed them **V**]**. Not transferable to Turkish law.
- Ongoing AI-news litigation (e.g., NYT v. OpenAI/Microsoft; publisher suits against Perplexity) concerns training and retrieval-based summarization **[K — not re-verified today]**. Direction of travel: summaries that substitute for the article are the contested zone. Ada's summaries are built from headline + excerpt only and drive traffic to the original, which is the defensible side.

### 1.2 How Google, Bing and Bundle-like aggregators operate

| Actor | What is shown | Controls respected | Notes |
|---|---|---|---|
| Google Search / News | title, snippet, thumbnail | robots.txt, `nosnippet`, `max-snippet`, `max-image-preview`, `data-nosnippet`; `Google-Extended` governs AI training use only **[K]** | Publishers opt in via crawling; licensing deals in several countries (Germany, France, Australia) after press-publisher laws/bargaining codes **[K]** |
| Bing | title, snippet | robots.txt, `noarchive`/`nocache`, `nosnippet` **[K]** | similar |
| Bundle (bundle.app) | headline, short card text, image, AI summary, link-out | `robots.txt` on bundle.app is `Allow: /` with sitemaps **[V]**. Its own legal pages: **Künye** lists only owner name, one address, and AWS as hosting provider (last updated 28 Jan 2026) **[V]**; Terms (updated 16 Sep 2021) and Privacy (15 Sep 2021) read as translated generic templates (headings such as "USER REPRESENTATIONS", a California residents section) **[V]** | Ada should outperform this: tailored texts, a real künye, a publisher opt-out page, AI labeling |

Observation (an opportunity, not a copy target): Bundle's legal set is minimal; Ada's transparency (publisher page, 24 h SLA, correction log, AI label) is a differentiator that also reduces legal risk.

### 1.3 Images: hotlink vs proxy/cache

| Option | Legal | Privacy | Reliability | Decision |
|---|---|---|---|---|
| **Hotlink** publisher image URL in `<img>` | Ada makes no copy, but still communicates the work to the public; embedding/framing in ways that bypass controls is exposed (*VG Bild-Kunst*) **[K]**; many publishers block hotlinks | **Leaks every reader's IP/User-Agent to the publisher** (contradicts our privacy texts) | Breaks | Do not use |
| **Signed allowlisted proxy + resize, short-lived cache** (BRIEF §5) | Ada reproduces a derivative (resized) copy → needs a basis: publisher-supplied image in the feed for syndication (enclosure / media:content) = implied license for display next to the item; otherwise risk | No reader data reaches publisher | Good | **Chosen**, with per-source image policy below |
| No image (logo/typographic placeholder) | Lowest | Best | Fine | Fallback and **default for social cards** |

Rules (also encoded in `CONTENT-POLICY.md`): proxy only images that came **from the feed itself** (enclosure, `media:content`, `media:thumbnail`, wp-json featured media) and only for sources whose `license.reuse` allows images; `og:image` scraping only if robots.txt allows the page fetch **and** the source is flagged `images.ogImage=true`; max edge 800 px, WebP, cache TTL 72 h (hard purge on takedown), no cropping that removes credits where credit is embedded; photographer credit passes through when present; **no publisher photos on Instagram/Facebook/WhatsApp cards unless the source has granted written social permission** (`license.reuse = "snippet+ai+social"`); thumbhash is computed but is not an image copy of significance.

### 1.4 AI summaries as derivative content

- A summary that restates facts in new words, based only on headline + excerpt, copies no protected expression; the risk is (i) close paraphrase of a distinctive excerpt, (ii) substitution for the article (reader never clicks), (iii) hallucinated or defamatory statements attributed to a source.
- FSEK treats adaptations (*işleme*) as a protected right of the author (art. 6 / 21 **[K]**); a mechanical close paraphrase can be argued as adaptation. Hence the output filter: **no run of 8 or more consecutive words may be copied from the excerpt** (case/diacritic-folded), summary ≤ 60 words, the original headline is always reachable, and the card always shows source + "Haberin orijinalini oku".
- Sending text to the LLM: titles/excerpts of news are not user data. Anthropic API default: inputs/outputs deleted within 30 days and not used to train models without permission **[V: Anthropic privacy-center / API docs via search]**; keep a note in the DPA register.
- TDM angle: if a source expresses a reservation (`tdm-reservation: 1` header or `/.well-known/tdmrep.json`, `noai`/`noimageai` robots meta or `X-Robots-Tag`, explicit ToS clause, or a publisher request) Ada sets `aiProcessing=false` for that source: it appears with extractive snippet only, no LLM call, no AI summary. This respects art. 4(3) DSM-style opt-outs although Ada is not training a model **[V for art. 4 concept; protocol names K]**.

### 1.5 robots.txt / TDM / noai signals

- BRIEF §5 rule 62: honor robots.txt for **page** fetches (not for RSS endpoints intentionally offered for syndication, but we still skip feeds disallowed in robots.txt: `license.robotsAllowsFeeds`).
- Check at onboarding and re-check monthly (job): robots.txt for `AdaBot` and `*`; `X-Robots-Tag` and `<meta name="robots">` with `noai`, `noimageai`, `nosnippet`, `max-snippet:N`, `max-image-preview:none`, `noarchive`; `tdmrep.json`; a visible "no aggregation/scraping" ToS clause; a `ai.txt`. Apply the most restrictive: `nosnippet` → headline only; `max-snippet:N` → excerpt ≤ min(N, 300); `max-image-preview:none` → no image.
- Publish `https://<domain>/bot` (User-Agent `AdaBot/0.1 (+https://adahaber.example/bot)`) with: who we are, purpose, IP/rate behavior, opt-out options (robots token `AdaBot`, e-mail, `/yayinci-basvuru`), contact.

### 1.6 Risk matrix and mitigations Ada implements

Likelihood (L) and Impact (I): 1 low to 5 high. Residual after mitigation.

| # | Risk | L | I | Mitigation implemented by Ada | Residual |
|---|---|---|---|---|---|
| R1 | Publisher complains about excerpts/thumbnails (cease-and-desist, FSEK art. 71 complaint) | 3 | 4 | headline + ≤300-char excerpt (default 180) from the **feed description**, never scraped body; source + author + link on every item (FSEK 36 attribution); per-source `license` flags; 24 h opt-out/takedown SLA; admin "disable source and purge" button; takedown log | 2 |
| R2 | Images infringe (esp. on social) | 3 | 4 | proxy only feed-supplied images for permitted sources; social cards are typographic by default; image cache purge on takedown; credit pass-through | 2 |
| R3 | AI summary too close to original / substitutes article | 3 | 3 | grounded only on title+excerpt; ≤60 words; 8-word overlap filter; click-through CTA; no summary when source count 1 and excerpt < 120 chars (extractive only) | 2 |
| R4 | AI hallucination/defamation (names, accusations, numbers) | 3 | 5 | entity/number grounding check (every number, proper noun and date in the summary must appear in the inputs); attribution style ("X'e göre"); refusal on thin evidence; sensitive-topic gate; user "Hatalı mı?" report; 4 h correction target; auto-revert to extractive after 3 reports | 2 |
| R5 | Turkish access-blocking order (5651 art. 8/9) or criminal complaint (TCK 217/A disinformation, defamation) for politically sensitive stories | 2 | 5 | political items: attribution-only, no editorial rewriting of headlines about named persons accusations, no AI "analysis"; fast removal; legal contact; keep Turkish and KKTC counsel on call | 3 |
| R6 | Personality-rights claim (names of victims, minors, suspects) | 3 | 4 | sensitive-content classifier + human queue; no autopost; initials/omit rule for minors and victims; removal within 24 h | 2 |
| R7 | Privacy (hotlink leakage, analytics) | 2 | 3 | proxy; no third-party trackers; first-party, IP-masked analytics | 1 |
| R8 | Meta demotes/blocks Ada accounts as "unoriginal" aggregator | 3 | 3 | original-value checklist per post type; limit reposts; no raw publisher photos; monitor reach | 2 |
| R9 | Store rejection (4.2.2 aggregator; 5.2 IP) | 3 | 3 | native-value narrative, source permission log, privacy labels, news declaration (Play) | 2 |
| R10 | Trademark/brand conflict ("Ada", "Bundle") | 4 | 3 | clearance search, config-driven brand, never "Bundle" | 2 |

---

## 2. Press and publishing law

### 2.1 Türkiye

- **Law 5651** (internet publications) **[V via search results and the Yönetmelik text on Lexpera]**:
  - art. 4: content provider responsible for all content it makes available; **not** responsible for third-party content it merely links to (art. 4(2)).
  - art. 5: hosting provider (*yer sağlayıcı*) has no duty to monitor, but must remove unlawful content once notified under arts. 8-9; arts. 8/9: court/authority orders for removal and blocking; art. 9 (as amended by Law 7253 of 2020) covers removal and/or blocking for personality-rights violations, with a pending Constitutional Court challenge noted in sources **[S: current status not verified]**.
  - **Information duty (tanıtıcı bilgi):** commercial or economic-purpose content providers (and hosting/access providers) must publish identifying details on the home page, reachable and under a "contact" heading, accurate and current: identity (name or title and responsible persons) **plus tax ID or trade registry number**, address, electronic contact address and **phone number**, and supervisory authority details if the service is licensed **[V: Yönetmelik art. 5 text via fetch]**. Content providers must also show their hosting provider's details **[V: art. 5(2)]**. MERSİS and KEP are **not** named in that text; they are market practice for Turkish companies **[V that they are absent; K for practice]**.
  - Hosting provider traffic-log retention: six months (Yönetmelik art. 7(1)(c)) **[V]**; applies to the hosting provider. If Ada runs its own servers it arguably becomes one for its own system, see data retention discussion in §3.
  - **Ek madde 4 (social network providers)** applies above 1 million daily Turkish visitors **[S]**; not relevant at launch, relevant to Meta.
- **Law 5187 (Basın Kanunu), as amended by Law 7418 (Official Gazette 18 Oct 2022, No. 31987)** **[S]**: internet news sites were added to the definition of periodical publications ("internet ortamında haber ya da yorum niteliğinde ... içeriklerin sunumunu yapan süreli yayın"). Status as an "internet haber sitesi" under the Press Law depends on filing a **beyanname** with the Basın İlan Kurumu-related process and meeting conditions; sites that do not qualify remain under Law 5651; non-compliance does not close a site but loses privileges (official ads via BİK, press card entitlements) **[S: from commentary on the bill and news summaries; the enacted text may differ — verify]**. The responsible editor (*sorumlu müdür*) regime (arts. 5-6) and künye/date-stamp duties attach to sites in scope **[S]**.
  - **Needs registration?** Not mandatory in the sense of a licence, as far as sources show; it is an elective status. Ada should **not** file as an internet news site at launch (it is an aggregator, not an editorial newsroom; filing triggers a responsible editor and press-law criminal exposure) but should **voluntarily meet the künye content** and 5651 information duty. Counsel to confirm that Ada's own AI-written text does not make it a "süreli yayın" by operation of law **[U]**.
  - Right of reply/correction (Basın Kanunu art. 14) applies to periodicals **[K]**; Ada's policy applies a voluntary equivalent (CONTENT-POLICY §8).
- **TCK 217/A** (publicly spreading misleading information, added by Law 7418, adopted 13 Oct 2022): elements per commentary are publicly spreading information about internal/external security, public order or public health that is false, with the specific purpose of causing fear/panic, in a way that may disturb public peace; the penalty range was **not** confirmed in my sources (one says under five years) **[S: penalty U]**. Relevance: an AI summary that asserts something false about a security or health event is the exact fact pattern. This is why AI is grounded and why breaking security/health items are extractive-only (CONTENT-POLICY §6).
- **Ticari elektronik ileti (Law 6563) / İYS:** commercial messages need consent via İYS **[K]**. News digests are not commercial; sponsor-bearing pushes or WhatsApp broadcasts could be. Keep sponsor content out of pushes/broadcasts in v1.

### 2.2 KKTC

- Press freedom is a constitutional right under the 1985 constitution **[S: pio.mfa.gov.ct.tr]**. Whether a KKTC online news portal must register (Basın Yasası, Information/Press department, Basın Konseyi membership norms) is **[U]** — I could not retrieve the KKTC Basın Yasası or registry rules (searches returned only Turkish law and academic overviews). **Action:** KKTC counsel to answer (1) is registration required for an online aggregator, (2) criminal defamation and insult provisions that publishers face, (3) election-period publication restrictions before 6 Dec 2026.
- The telecom regulator (BTHK) tüzük of 28 Jun 2019 refers to a Kişisel Verilerin Korunması Yasası and a Kişisel Verileri Koruma Kurulu **[V: PDF read]**; see §3.

### 2.3 Which law reaches Ada?

- A site hosted/operated in KKTC is outside Turkish jurisdiction, but **Turkish access-blocking under 5651 can be ordered against any site accessible in Türkiye** **[K]**. Ada's audience includes Türkiye. So the Turkish rules are relevant regardless of incorporation; KKTC rules apply to a KKTC entity. Design to satisfy both.
- Entity options (business decision; both counsel needed): (A) KKTC Ltd. — natural for KKTC identity; but Apple/Google/Meta enrollment from a KKTC entity may be harder **[U: not verified; ask]**; (B) Turkish Ltd. Şti./A.Ş. — straightforward for D-U-N-S, Meta Business Verification, TÜRKPATENT, VERBİS and KEP; brings 5651/5187 directly; (C) UK or EU entity — easy store enrollment, GDPR/UK GDPR applies strictly. Do not decide silently; list in checklist L-01.

### 2.4 What the Künye page must contain (Ada standard)

Union of the Turkish 5651 information duty **[V]**, press-law internet-news künye content **[S]** and good practice:
1. Trade name / owner, legal form; 2. registered address; 3. tax number or trade registry number (and MERSİS if Turkish); 4. phone and e-mail, KEP address if a Turkish company; 5. responsible person for content (name or role); 6. hosting provider name and address; 7. supervisory authority if any (none expected); 8. contact for takedown/copyright (`yayinci@…`) and personal-data contact; 9. content-update date note; 10. the sentence that Ada aggregates third-party news and links to the original; 11. brand/owner of AI features (Anthropic mention in privacy policy). Draft: `docs/legal/kunye.tr.md`.

---

## 3. Data protection

### 3.1 Which regimes apply

| Regime | Applies when | Key points for Ada |
|---|---|---|
| **KVKK 6698 (Türkiye)** | Processing of personal data of persons in Türkiye by automated means; no explicit territorial clause, supervisory practice reaches foreign services targeting Turkish users **[K]** | principles (art. 4), processing conditions (arts. 5-6), erasure/anonymization (art. 7), transfers abroad (art. 9, rewritten by Law 7499, in force 1 Jun 2024), notice (art. 10), rights and 30-day response (arts. 11, 13), security and breach notice (art. 12), VERBİS (art. 16) **[K except where marked]** |
| **KKTC Law on Protection of Personal Data (89/2007)** | KKTC controllers | Passed 2007 per academic source **[S]**; a KKTC board (Kişisel Verileri Koruma Kurulu) exists and signed a cooperation protocol with Türkiye's KVK Kurumu in April 2024 **[S]**; registry and transfer rules **[U]**. Text could not be retrieved. |
| **GDPR / UK GDPR / ePrivacy** | Offering services to people in the EU/UK (students, expats, many British residents in KKTC) or monitoring behavior there | Art. 3(2) targeting; DPO not required at this scale; consent for non-essential cookies; art. 8 age 13-16; transfer tools (SCC); 72 h breach notice **[K]** |

**Design principle:** treat KVKK as the baseline (strictest procedurally for us) and add GDPR-style transparency and rights. One privacy policy, one aydınlatma metni, one set of rights.

### 3.2 Anonymous device profile: legal characterization

- The device token, push token, follow/mute lists and bookmarks form a **pseudonymous profile**. Under KVKK "identifiable" is enough, so these are personal data once linkable to a device; the same under GDPR recital 26. Marketing it as "anonymous" is fine as a product description but legal texts say "no account, no name/e-mail/phone/ID" and describe identifiers honestly.
- **Legal bases (KVKK art. 5):** profile for follows/bookmarks = performance of the service the user asked for (art. 5/2-c, *sözleşmenin ifası*) and legitimate interest (5/2-f) for security/fraud/rate limiting; **push = explicit consent via OS permission + in-app opt-in** (art. 5/1 *açık rıza*; revocable); analytics = legitimate interest with minimization (see 3.3); "Haberlere Sor" = explicit consent at first use (also Apple 5.1.2(i)).
- **Privacy by design adjustments recommended to the architect/mobile/web owners (REQUESTS.md):**
  1. **Lazy profile creation:** `POST /v1/devices` is called only when the user first follows/bookmarks/subscribes to push, not on first launch. Pure readers have no identifier.
  2. Analytics identifier is **separate and rotating** (rotating salted hash, e.g., 30-day epoch), not the device token.
  3. `DELETE /v1/devices/me` purges profile, push tokens, bookmarks, follows, history, Ask logs, analytics link; add `GET /v1/devices/me/export` (JSON) for access/portability.
  4. IP addresses are not stored in analytics; truncated (/24 for IPv4, /48 for IPv6) at the edge if needed for abuse limits.
  5. No third-party SDKs that profile users (no ad SDKs, no Google Analytics, no Meta SDK in v1).

### 3.3 Analytics, cookies, local storage, consent banner

- **KVKK Çerez Uygulamaları Rehberi (June 2022) [V: PDF read]:** strictly necessary cookies need no explicit consent (Criteria A/B); **first-party analytics cookies can fall under Criterion B (no explicit consent) when limited to anonymous audience/performance statistics**, with recommended safeguards: IP masking, no cross-site tracking, reasonable cookie lifetime, no transfer to third parties (section 5.9). Anything beyond (third-party analytics, advertising, cross-site profiling) needs explicit consent.
- **EU ePrivacy (art. 5(3))** is stricter; many authorities require consent even for analytics unless narrowly exempt **[K]**. Ada's EU exposure is low (not targeted at the EU); the cookieless approach below makes it moot.
- **Recommendation for web:** use **no non-essential cookies**. Essential storage only: theme, language, a device token if the user opted into personalization (localStorage), consent choice. First-party, cookieless, aggregated audience counts (daily salted hash, no cross-day tracking). Show a **small informational notice** (not a consent wall) on first visit with a "Gizlilik ayarları" link; if a future feature needs non-essential cookies (embedded video, ads), add granular opt-in then. Mobile: no banner; permission prompts for notifications; an in-app "Gizlilik" screen with analytics toggle (default on, aggregate only; one tap to disable) **[design choice; counsel to confirm default-on is acceptable. Safer alternative: default-off in EU/UK locales]**.
- Draft: `cerez-politikasi.tr.md`.

### 3.4 Retention (proposed)

| Data | Purpose | Retention |
|---|---|---|
| Device profile (follows, mutes, bookmarks, history) | personalization | until deleted by user or **12 months of inactivity**, then purged |
| Push token | send alerts | until revoked; removed on provider "DeviceNotRegistered" receipt or **60 days without app open** |
| Analytics events (rotating id) | product improvement | raw **90 days**, then aggregated and anonymous |
| "Haberlere Sor" questions | answer + abuse monitoring | **30 days**, not linked to device token |
| Server access logs (IP, UA) | security, abuse, legal | **30 days** if hosted on a third-party host that itself keeps 5651 logs; **180 days** if Ada operates its own servers (Law 5651 hosting-provider log duty, see §2.1; counsel to confirm which applies) |
| Publisher requests/takedown records | accountability | 5 years (limitation periods) |
| Backups | disaster recovery | 35 days rolling; deleted data ages out of backups within this window |

### 3.5 Data-subject requests, breach, VERBİS

- Channels: in-app delete/export; `{{PRIVACY_EMAIL}}`; KVKK art. 13 response within **30 days**, free of charge in principle **[K]**; GDPR one month. Honest limit: we can only find data tied to a device token; the policy says so.
- Breach: KVKK art. 12(5) notify the Board within 72 hours of discovery and data subjects without delay **[K]**; GDPR 72 h; keep an incident runbook.
- **VERBİS:** exemption for controllers with fewer than 50 employees **and** annual balance sheet total below 100 million TL (2023/1154) unless main activity is special-category data **[S: via Board decision summaries; 2025/1572 and 2025/2393 refined it]**. A small Ada company is likely exempt, but the exemption covers only registration, **not** notice, security or deletion duties. Counsel to confirm at incorporation. DPO is not mandatory under KVKK; appoint a contact person (`{{DPO_OR_CONTACT}}`).

### 3.6 Children

- Ada rates **13+** (see §4); no age collection (data minimization). Terms say users under 18 should use the app with a parent's awareness; push and AI Q&A are opt-in. GDPR art. 8: consent age 13-16 depending on Member State **[K]**; KVKK has no fixed age, general capacity rules apply **[K]**. Apple 5.1.4 bars third-party analytics/ads for kids' apps; Ada is not in the Kids Category **[V]**. Google: do not declare the app as child-directed (not Families) **[K]**.

### 3.7 International transfers

| Recipient | What | Where | Mechanism proposal |
|---|---|---|---|
| Hosting provider `{{HOSTING_PROVIDER}}` | all server data | `{{HOSTING_REGION}}` | choose Türkiye or EU; if outside Türkiye: SCC + notify the Board within 5 business days of signing (art. 9 as amended, via Board's Standard Contract Notification module) **[S: 04.06.2024 Board decision 2024/959 published four SCC texts; Regulation published 10 Jul 2024 No. 32598; the 5-business-day notice from search summaries]** |
| Anthropic PBC (US) | headlines/excerpts for summaries; user questions for "Haberlere Sor" | US | commercial API terms (30-day deletion, no training by default **[V]**) + SCC/notification for user-question data; summaries contain no user data; first-use consent for questions |
| Expo (Expo Inc., US) → Apple/Google | push tokens, notification title/body | US | Expo stores tokens and sends notifications via its queue to APNs/FCM **[V: Expo docs]**; retention of tokens at Expo not verified **[U]**; alternative: native FCM/APNs tokens with own sender to avoid Expo as processor |
| Meta Platforms | content published to Pages/IG/WhatsApp | Ireland/US | only when publishing is enabled; no user personal data sent |
| App Store / Google Play | distribution | — | their own terms |

Unknown: Türkiye's Board had not (as far as I could verify) published adequacy decisions; KVKK may treat KKTC as "yurt dışı" **[U]**; ask counsel.

---

## 4. App stores and Meta

### 4.1 Apple App Store Review Guidelines (read 2026-11-25 **[V]**; the fetched copy was truncated after 5.2.5)

| Guideline | Applies to Ada | Action |
|---|---|---|
| 1.1.6 false information; 1.1.7 exploiting violent conflicts, attacks, epidemics | AI errors, sensational cards | grounding, sensitive-topic rules |
| 1.2 UGC (also names "AI content creation apps") | no UGC; "Haberlere Sor" produces AI text | add in-app "Bildir" on AI answers, published contact info; no comments in v1 |
| 2.3 accurate metadata; 2.3.7 unique name, 30-character limit | store name | "Ada" alone is unlikely to be available; use "Ada Haber" style and verify uniqueness |
| 4.2 / 4.2.2 minimum functionality: web clippings, **content aggregators** or link collections are not enough | core risk | review notes list native features (offline, push, personalization, TTS, widgets, Rehber) |
| 4.5.4 push: not required to function, no sensitive info, promotional pushes need opt-in | breaking alerts | opt-in prompt after value shown; no sponsor pushes |
| 5.1.1(i) privacy policy link in metadata and in-app; (ii) consent and easy withdrawal; (iii) minimization; (v) account deletion only if account creation | no accounts | still provide in-app "Verilerimi sil" (device purge) |
| 5.1.2(i) disclose and get explicit permission before sharing personal data with **third-party AI** | "Haberlere Sor" | first-use consent sheet; do not send device token or profile to the LLM |
| 5.1.2(iii) no covert profiles | personalization | profile only from explicit actions |
| 5.2.1 IP; **5.2.2 use third-party content only as the service's terms permit** | publisher ToS | source `tosReviewed`, `license` flags, onboarding checklist |
| Age rating | new 13+/16+/18+ tiers; updated questionnaire required by 31 Jan 2026 **[S]** | answer questionnaire; expected 13+ or 16+ because news can show realistic violence; "infrequent/mild" vs "frequent" answers decide |

Privacy nutrition label draft (Apple) and Data safety draft (Google), assuming the design in §3: **Identifiers** (device ID/push token) — collected, linked to the user's profile content, used for app functionality; **User content** (bookmarks/follows; optional questions) — app functionality; **Usage data** (product interaction, aggregated) — analytics, **not** linked to identity, **not** used for tracking; **Diagnostics** (crash logs) — app functionality. No tracking → no ATT prompt. Revisit if any SDK changes this.

### 4.2 Google Play

- **News & Magazine policy [V]:** in-scope apps (news/magazine category or self-described as news; aggregators "including those that use AI") must complete the Play Console **declaration** (required from 27 Aug 2025; a later reminder said apps without it would be removed — verify the status in the Console); contact info on a URL, **also findable in-app and identical to the declared URL**; social links alone insufficient; **each article identifies its source**; content freshness (news items no more than 30 days old, apps need regular updates); ads or affiliate revenue must not be the primary purpose.
- **Data safety form**, privacy policy URL, target audience 13+ (not Families), IARC content rating **[K]**.
- **AI-generated content policy [S]:** applies to apps that generate content with AI as a central feature (chatbots, image/video generation); it requires in-app report/flag without leaving the app. Summarization is probably outside the core scope, but "Haberlere Sor" is a chat feature: ship **in-app report** on AI output anyway.
- **Account deletion** requirements target apps with account creation; Ada has none, still list the deletion mechanism in the Data safety form **[K]**.
- **New personal developer accounts** must run a closed test with at least 12 testers opted in for 14 continuous days before production **[V: Google help page via search, rule applies to personal accounts created after 13 Nov 2023]**; organization accounts reportedly exempt **[S]** and need a D-U-N-S number (which can take weeks **[S]**).
- Store availability: KKTC is not a store region as far as I know; users in KKTC typically use Türkiye, Cyprus or UK storefronts/Play countries **[U: not verified — check Apple/Google country lists; make the app available in Türkiye, Cyprus, UK, Germany]**.
- Required URLs (both stores): privacy policy, support/contact (must be a real page, with e-mail), terms, marketing URL, **data-deletion info page**, **news contact page** (Play).

### 4.3 Meta platforms

- **Instagram content publishing (Graph API):** Instagram Professional account; Advanced Access requires **App Review + Business Verification** **[V: developers.facebook.com app-review and permissions pages via search]**; permission names differ by login type (Instagram Login: `instagram_business_content_publish`; Facebook Login: `instagram_content_publish` plus Page permissions); at least one successful API call before requesting Advanced Access; **50 API-published posts per rolling 24 h**. Request only needed permissions (over-requesting is a common rejection cause) **[V]**.
- **Facebook Pages:** publishing as the Page via Page access tokens; Page admin role required; `pages_manage_posts`/`pages_read_engagement` family **[K — not re-verified]**. Apps used only by role-holders (our own team) can operate in development/standard mode without review on our own assets **[K]**.
- **WhatsApp Business Platform:** business-initiated messages outside the 24-hour window require **opt-in** with clear statement and clear opt-out; template messages; opt-in can be collected via website/SMS/WhatsApp thread **[V: Meta docs via search]**; business verification is needed to raise limits **[K]**. **Since 15 Jan 2026 Meta bars general-purpose AI chatbots from the Business API; business-function bots remain allowed [S]** — so a WhatsApp "Haberlere Sor" bot would be high risk; do not build it. **WhatsApp Channels:** I could not verify an official API for posting to Channels **[U]**; plan manual/scheduled copy-paste export of the digest text. In-app **share via wa.me links is user-initiated and needs no Meta approval** **[K]**.
- **Instagram unoriginal-content policy:** monetization penalties from July 2025 and, from **30 Apr 2026**, accounts mainly posting unoriginal content are excluded from recommendations; originality means made by the account or materially edited with meaningful enhancement; credit alone does not qualify; assessed over a month **[S]**. Mitigation list: every card carries Ada-written neutral headline + context + source count; vary formats (services cards, weekly recap, explainer carousels); limit pure headline reposts to ≤ 60% of posts; no publisher photos; monitor reach weekly.
- Meta's Pages/IG terms prohibit misleading content and political ad rules require authorization if ads are used (no ads in v1) **[K]**.

---

## 5. AI disclosures and safety

### 5.1 Labeling and disclosure

- Every AI element shows **"AI özeti"** (and "AI başlık" for neutral headline), with a tap-through explainer: "Yapay zeka tarafından yalnızca kaynakların başlık ve özetinden üretildi, hata içerebilir; orijinali okuyun." Source count and links always shown. Original headline always one tap away.
- **EU AI Act art. 50(4):** deployers of AI that generates text published to inform the public on matters of public interest must disclose it unless a human has reviewed/edited under editorial responsibility. Art. 50 transparency duties applied from **2 Aug 2026**, with the Omnibus only shifting art. 50(2) marking for systems already on the market (to 2 Dec 2026) **[S: Ropes & Gray, Sidley, Goodwin summaries; Commission guidelines adopted 20 Jul 2026 per one source; verify against the Official Journal]**. Ada is outside the EU, but EU-hosted and EU-used outputs make compliance prudent: always label.
- Türkiye: I found no enacted AI statute **[U]**; KVKK published "Üretken Yapay Zekâ ve Kişisel Verilerin Korunması Rehberi (15 Soruda)" in November 2025: KVKK applies if personal data is processed at any lifecycle stage; users should not enter identifying data into AI tools **[S]**. Apply to "Haberlere Sor": warn users not to type personal data.

### 5.2 Accuracy and hallucination handling

Generation: low temperature, schema-bound output, inputs = title + excerpt + source names only, instructions to attribute (X'e göre), no speculation, no figures not in inputs, refuse when evidence is thin ("Bu haber için yeterli kaynak yok").
Post-checks (hard gates): numbers, dates, proper nouns, organizations must appear in the inputs (folded match); no ≥8-word copy; length cap; forbidden-words list (loaded terms); sensitive-topic classifier. Failures fall back to the extractive snippet.
Runtime: "Hatalı mı?" report button; admin console shows reported items; 3 reports or 1 editor flag → auto-revert to extractive and queue for review; each AI correction logged with timestamp and shown as "Düzeltildi" when the change affects meaning.

### 5.3 Sensitive-topic handling

See `CONTENT-POLICY.md` §6 for the operational table. Principles: no push and no social autopost for violence, minors, suicide/self-harm, sexual offences, obituaries, named suspects/victims; never speculate on cause of death; no method details for suicide (media-reporting guidelines of WHO **[K]**); helpline text uses only verified local numbers (`{{KKTC_HELPLINE_VERIFIED}}`, do not invent); graphic items are label-and-blur; crime involving private persons gets initials or omission and no AI embellishment.

### 5.4 Neutrality in the KKTC political context

Rules: use official names and self-descriptions as the source uses them, in quotes and attributed; the AI never adopts contested terms (e.g., political characterizations of the Cyprus issue, military events, recognition language) as its own voice; no endorsement; "X'e göre / X iddia etti / X açıkladı"; both sides' statements get symmetric treatment in clusters; headline rewrite must not remove attribution; no polls/predictions without methodology and source; party and candidate names appear only as in the source. A glossary of "contested terms to attribute" is maintained by the editor (CONTENT-POLICY §7).

### 5.5 Election period (6 Dec 2026 **[S: news reports of a parliamentary and local election on 6 Dec 2026; verify with YSK]**)

- From now until results are final: **election mode** on. Political items: extractive-only (no AI rewrite), no autopost, no push except official results/official announcements; results only from YSK/official channels or agencies, attributed; on election day no "who is winning" statements before official counts; opinion polls only with publisher, method and date; check KKTC Seçim ve Halkoylaması Yasası for publication/poll restrictions **[U]** and Turkey-side rules for Turkish users **[U]**. Document a rollback switch (`ADA_ELECTION_MODE=1`).

### 5.6 Moderation workflow and correction policy

Ingest → source-level rules → classifier tags (sensitive, political, minors, graphic) → AI gates → publish/hold; held items enter the admin queue with SLA (breaking: 15 min; else 4 h in daytime); reports and publisher requests enter the same queue; all actions logged (who/when/why); weekly review of reports and false positives. Corrections: see CONTENT-POLICY §8 (AI error fix target 4 h; publisher factual dispute links to publisher's correction; right-of-reply requests handled within 24 h acknowledgement and 72 h resolution).

---

## 6. Brand

### 6.1 Checking "Ada"

1. **TÜRKPATENT:** the portal at turkpatent.gov.tr (reachable, HTTP 200 **[V]**) offers online trademark search (Marka Araştırma). Search "ADA", "ADA HABER", "ADA KKTC", phonetic variants (ADA, ADDA, ADA+), figurative marks, in **Nice classes 9 (apps/software), 38 (news transmission/communication), 41 (news/online publishing, entertainment), 42 (SaaS/hosting)**, optionally 35 (advertising) and 45. Also check owner conflicts with Bundle (we do not use the word "Bundle" at all). Filing fees for 2026 reported by third-party sites: roughly 2,820 TL for the first class, 2,820 TL second class, 3,150 TL each further class, 7,010 TL registration (**[S: kobitime/quasa; verify in the 2026 Tebliğ, amended 31 Oct 2026 per one source]**).
2. **EU/UK/WIPO:** TMview (tmdn.org, HTTP 200 **[V]**) and WIPO Global Brand Database (branddb.wipo.int, HTTP 200 **[V]**) for EU/UK/international marks if EU/UK expats are a market.
3. **KKTC:** trademarks are registered locally; a Mondaq article refers to the "Ticaret Markaları Yasası" and a filing at the Resmi Kabz Memurluğu ve Mukayyitlik Dairesi **[S: snippet only]**. A Turkish registration does not by itself protect in KKTC; plan a KKTC filing in parallel. KKTC counsel to confirm the office, class system and fees **[U]**.
4. **Distinctiveness:** "ada" means "island" and is also a given name, a programming language, a US disability-law acronym (ADA), and the brand of various apps. A mark made of one common word for news services is weak; combining with a device ("Ada Haber" + logo) improves registrability but limits scope. Expect examiner objections; consider a more distinctive name before investing.
5. **Observed today (2026-11-25):** iTunes Search (TR) shows an existing app named "ADA - North Cyprus Assistant" by an individual developer in the Travel category **[V]**; adahaber.com, adahaber.net, adakktc.com and adahaberleri.com resolve as registered in RDAP **[V for .com via Verisign RDAP, .net via the .net RDAP]**; availability of ada.com.tr, adahaber.app and `.nc.tr` names was not verifiable (no RDAP; check at nic.tr, which was unreachable from here **[U]**).
6. **Domain/handle strategy:** keep the brief's placeholder `adahaber.example` out of production; register the final brand on `.com` and `.com.tr` (and `.nc.tr` if eligible: Northern Cyprus' second-level names `.ct.tr`/`.nc.tr` exist under .tr administered by NIC.TR **[S]**; eligibility documents **[U]**); reserve the same handle on Instagram, Facebook, X, TikTok, YouTube, WhatsApp Channels before announcing; verify availability manually.
7. **App name collisions:** Apple 2.3.7 requires a unique name **[V]**; expect to ship as "Ada Haber" or another suffix; Google Play titles are not unique but trademark complaints are common.

### 6.2 Why we must not use "Bundle" branding

Bundle's name, logo, UI copy and screens belong to Bundle Haber Bilişim Teknoloji A.Ş. **[V: App Store seller record]**; copying is trademark infringement and unfair competition (TTK 54-55 **[K]**), grounds for store removal (Apple 4.1 copycats, 5.2.1; Google impersonation/IP policies **[K]**), and contradicts BRIEF rule 5. Functionality parity is lawful; look-and-feel must be original (see design docs). Do not use "Bundle" even descriptively in store keywords, ads, or social copy ("a Bundle alternative") without counsel approval.

---

## 7. Launch checklist (owners and priority)

Owners: **FND** founder/owner; **LAW-TR** Türkiye counsel; **LAW-KK** KKTC counsel; **ENG-API**, **ENG-WEB**, **ENG-MOB**; **EDIT** editorial/content lead; **PRIV** privacy contact; **DES** design. P0 = before any public launch; P1 = within 30 days; P2 = later. Status: all **open** as of 2026-11-25.

| ID | Pri | Item | Owner |
|---|---|---|---|
| L-01 | P0 | Decide legal entity and jurisdiction (KKTC / Türkiye / UK-EU); obtain company numbers; fill all `{{PLACEHOLDERS}}` | FND + LAW-TR + LAW-KK |
| L-02 | P0 | Lawyer review of all drafts in `docs/legal/` (Turkish and KKTC counsel) | FND |
| L-03 | P0 | Publish legal pages under `/gizlilik`, `/kullanim-kosullari`, `/kunye`, `/cerez-politikasi`, `/kvkk-aydinlatma`, `/icerik-kaldirma-ve-telif`, `/yayinci-basvuru`, `/bot` (+ English) and link from app settings and footer | ENG-WEB + ENG-MOB |
| L-04 | P0 | Takedown/opt-out pipeline: form, mailbox `{{PUBLISHER_EMAIL}}`, admin "disable source + purge items + purge image cache", log, 24 h SLA, on-call rota | ENG-API + EDIT |
| L-05 | P0 | Enforce content rules in code: excerpt cap, no full text, per-source license flags (`reuse`, image policy, `aiProcessing`), robots/TDM checks, social-cards typographic default | ENG-API |
| L-06 | P0 | AI gates: grounding check, 8-word overlap filter, refusal, "AI özeti" label, "Hatalı mı?" report, auto-revert | ENG-API + ENG-WEB + ENG-MOB |
| L-07 | P0 | Election mode (`ADA_ELECTION_MODE`) and politics autopost exclusion live before 6 Dec 2026 | ENG-API + EDIT |
| L-08 | P0 | Privacy-by-design changes: lazy device creation, separate rotating analytics id, delete + export endpoints, no third-party trackers | ENG-API + ENG-MOB + ENG-WEB |
| L-09 | P0 | Consent sheets: push opt-in, first-use "Haberlere Sor" AI consent, informational web notice | ENG-MOB + ENG-WEB |
| L-10 | P0 | Trademark/name clearance for "Ada" or alternative; domains and social handles reserved | FND + LAW-TR |
| L-11 | P0 | Source onboarding review against CONTENT-POLICY §2 for every enabled source; record ToS/robots review date | EDIT |
| L-12 | P0 | Incident runbook (breach 72 h, takedown escalation, AI error) | PRIV + ENG-API |
| L-13 | P1 | Apple Developer + Google Play organization accounts (D-U-N-S), Play 12-tester rule if personal, App Store review notes explaining native value (4.2.2) | FND + ENG-MOB |
| L-14 | P1 | Google Play **News declaration** and in-app contact URL; Data safety; Apple privacy labels; age ratings; IARC | ENG-MOB + PRIV |
| L-15 | P1 | Hosting/Anthropic/Expo DPAs; art. 9 KVKK transfer mechanism and Board notification if SCC used | PRIV + LAW-TR |
| L-16 | P1 | VERBİS determination memo; privacy contact/DPO designation | LAW-TR + PRIV |
| L-17 | P1 | Meta: Business Verification, Instagram Professional account, Facebook Page, app roles, App Review for publishing permissions; keep `ADA_DRY_RUN_SOCIAL=1` until approved | FND + ENG-API |
| L-18 | P1 | Outreach to publishers (partnership/consent), prioritize big KKTC outlets; collect written social-image permissions | EDIT + FND |
| L-19 | P1 | Counsel answers on open KKTC questions (press registration, defamation, election rules, copyright statute, data law) | LAW-KK |
| L-20 | P2 | Monthly robots/TDM recheck job; quarterly legal review; SLA reporting page | ENG-API + EDIT |
| L-21 | P2 | Press-law status decision (voluntary internet news site filing?) | LAW-TR |
| L-22 | P2 | Accessibility statement and complaint channel | ENG-WEB + DES |

---

## 8. Open questions for counsel

1. Does a KKTC (and/or Turkish) online aggregator need press registration; does AI-authored text make it a periodical?
2. Exact FSEK art. 36/37 reading for headline + short excerpt + thumbnail; is there a Turkish or KKTC press publishers' right proposal?
3. KKTC copyright, press, data-protection and trademark statutes (numbers, text, regulators, fees) — none retrieved today.
4. Is KKTC "yurt dışı" for KVKK art. 9; any adequacy decision; is the KKTC board's registry mandatory?
5. Default-on first-party analytics for EU/UK locales; whether the informational notice suffices.
6. Whether Ada operating its own server is a "yer sağlayıcı" for 6-month log retention.
7. Entity location vs store enrollment (Apple/Google/Meta) for a KKTC entity.
8. Election-period publication/poll restrictions in KKTC for 6 Dec 2026.

## 9. Verification log (what I actually fetched, 2026-11-25)

| Source | Result |
|---|---|
| `bundle.app/robots.txt` | 200, `Allow: /`, sitemaps listed [V] |
| `bundle.app/tr/kunye`, `/gizlilik-politikasi`, `/kullanim-kosullari` | 200 (Next.js RSC payload parsed): künye = owner, address, AWS hosting, last updated 28 Jan 2026; privacy 15 Sep 2021 (11 sections, template-like); terms 16 Sep 2021 (25 sections incl. California) [V] |
| WIPO Lex Turkish copyright law (English) | read arts. 22-25, 35-38, 71-75 summaries [V]; mevzuat.gov.tr page not machine-readable |
| KVKK Çerez Uygulamaları Rehberi PDF (61 pages) | downloaded, parsed; section 5.9 first-party analytics read [V] |
| BTHK electronic communications tüzük (KKTC, Resmî Gazete 28 Jun 2019) | downloaded; references KKTC data protection law and board [V] |
| Lexpera 5651 Yönetmelik text | arts. 5, 7 read [V] |
| Apple Review Guidelines | fetched (truncated after 5.2.5) [V] |
| Google Play News policy page (9949730) | read [V] |
| Search-only (secondary) | Law 7418/5187, VERBİS thresholds, KVKK art. 9 changes, Anthropic retention, Meta policies, Instagram Apr 2026 policy, AI Act art. 50 status, KKTC election date, Google Play AI/closed-test rules, TÜRKPATENT fees [S] |
| iTunes Search API (TR) | existing "ADA - North Cyprus Assistant" app found [V] |
| RDAP | adahaber.com, adakktc.com, adahaberleri.com registered; adahaber.net registered [V] |
| Not obtainable | KKTC statutes (press, copyright, trademark), nic.tr, mevzuat.gov.tr text, Meta policy pages in full [U] |

## 10. Source URLs

- FSEK (English text) https://www.wipo.int/wipolex/en/text/499171
- Law 5651 Yönetmelik (Lexpera) https://www.lexpera.com.tr/mevzuat/yonetmelikler/internet-ortaminda-yapilan-yayinlarin-duzenlenmesine-dair-usul-ve-esaslar-hakkinda-yonetmelik
- KVKK Çerez Rehberi https://kvkk.gov.tr/Icerik/7353/Cerez-Uygulamalari-Hakkinda-Rehber
- KVKK Üretken YZ rehberi https://www.kvkk.gov.tr/Icerik/8547/uretken-yapay-zeka-ve-kisisel-verilerin-korunmasi-rehberi-15-soruda
- KVKK yurt dışı aktarım https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim ; SCC duyurusu https://www.kvkk.gov.tr/Icerik/7938/Standart-Sozlesmeler-ve-Baglayici-Sirket-Kurallarina-Iliskin-Dokumanlar-Hakkinda-Kamuoyu-Duyurusu
- KKTC BTHK tüzük https://www.bthk.org/Documents/tuzukler/kvt.pdf
- Apple guidelines https://developer.apple.com/app-store/review/guidelines/ ; age rating update https://developer.apple.com/news/upcoming-requirements?id=07242025a
- Google Play news policy https://support.google.com/googleplay/android-developer/answer/9949730 ; AI-generated content https://support.google.com/googleplay/android-developer/answer/14094294 ; app testing requirement https://support.google.com/googleplay/android-developer/answer/14151465
- Meta Instagram app review https://developers.facebook.com/docs/instagram-platform/app-review ; WhatsApp opt-in https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in
- Instagram April 2026 policy https://techcrunch.com/2026/04/30/instagram-restricts-reach-of-content-aggregators-in-new-crackdown/
- AP v. Meltwater summary https://www.copyright.gov/fair-use/summaries/ap-meltwater-sdny2013.pdf
- DSM Directive art. 4 https://www.legislation.gov.uk/eudr/2019/790/article/4
- Anthropic API data retention https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention
- Expo push FAQ https://docs.expo.dev/push-notifications/faq/
- TÜRKPATENT https://www.turkpatent.gov.tr/ ; TMview https://www.tmdn.org/tmview/ ; WIPO Brand DB https://branddb.wipo.int/
- KKTC trademark overview (Mondaq) https://webiis08.mondaq.com/turkey/trademark/1175214/trademark-registration-in-turkish-republic-of-northern-cyprus
- Law 7418 commentary https://www.hukukihaber.net/internet-haberciliginde-neler-degisiyor-basin-kanunu-degisiklik-teklifi-degerlendirmesi-5/amp
- KKTC election news https://www.haberhurriyeti.com/haber/28678400/girnedeki-gemi-faciasinin-ardindan-secim-takvimi-netlesti-kktcde-sandik-6-aralikta
