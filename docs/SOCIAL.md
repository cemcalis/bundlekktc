# Social Distribution Engine (`apps/api/src/modules/social`)

Cards (satori + resvg), tracked short links, captions, approval queue, autopilot, and adapters for Instagram, Facebook Pages and WhatsApp Cloud API. **Dry-run is the default** (`ADA_DRY_RUN_SOCIAL=1`): everything is rendered and queued, nothing is sent. Platform facts below were fetched from the official Meta pages on **2026-11-27**; machine-readable copy: `apps/api/data/social/platform-specs.json`.

## What is where
| Piece | Code | Notes |
|---|---|---|
| Cards | `render.ts`, `templates.ts`, `fit.ts`, `fonts.ts`, `art.ts` | 1080x1920 story, 1080x1350 portrait, 1080x1080 square, 1200x630 og; standard, breaking ("SON DAKİKA"), category-colored, hub (category/rehber), services, digest carousel (cover/slides/CTA + QR); light/dark; PNG disk cache keyed by input hash (`ADA_SOCIAL_CACHE_DIR`, default `data/social-cache`); `social_assets` bookkeeping |
| Routes | `index.ts` | `GET /og/story\|article\|category\|rehber/:id.png\|jpg?f=story\|portrait\|square\|og&v=light\|dark`, `/og/digest/:edition-:slide.png`, `GET /l/:code` (302, no-store), `GET /v1/stories/:ref/share`, `/admin/social/*`, `GET\|POST /webhooks/whatsapp` |
| Links | `links.ts` | `shortLinkFor(deps, subject, channel)`; UTM `utm_source=whatsapp\|instagram\|facebook\|card\|direct`, `utm_medium=social`, `utm_campaign=<kind>`, `utm_content=<shortId>`; clicks hold no IP/UA, only a coarse class (ios/android/desktop/bot/unknown) and the referrer host; 90-day pruning |
| Captions | `captions.ts`, `data/social/caption-templates.{tr,en}.json` | 6 platforms x 8 kinds x 4 variants per language; deterministic per subject; WhatsApp `*bold*`/`_italic_`; Instagram never carries a clickable link (link in bio / link sticker); Facebook carries the short link; hashtags IG 8-12, FB at most 3; AI-label lines; emoji policy (one category emoji, red dot for breaking, none for sensitive classes) |
| Queue | `queue.ts` | states draft, pending_approval, approved, scheduled, published, dry_run, failed, blocked, cancelled; `enqueuePost` (blocked with reason when `canAutopost` fails or election mode + politics), `approvePost` and `publishDue` re-check the gate; blocked can only be cancelled |
| Autopilot | `jobs.ts` | Europe/Nicosia: services card 07:00, morning digest 07:30 (+07:50 retry), midday highlight 12:30, evening digest 18:30 (+18:50), weekly recap Sunday 19:30, breaking poll every 2 min (`enqueueBreakingFor` for events), publish every minute, click retention 04:15. Autopilot posts are `scheduled` only if dry-run is on or `ADA_SOCIAL_AUTOAPPROVE=1`; otherwise they wait for approval |
| Adapters | `adapters/*` | Instagram, Facebook, WhatsApp; HTTP via `fetch` (mockable); token in the `Authorization: Bearer` header, never in URLs or logs |

Env: `ADA_SOCIAL_CHANNELS` (default `instagram,facebook,whatsapp`), `ADA_SOCIAL_AUTOAPPROVE`, `ADA_SOCIAL_AUTOPILOT=0` (disable scheduler), `META_GRAPH_VERSION` (default v27.0), `WHATSAPP_TEMPLATE_DIGEST`, `WHATSAPP_DAILY_LIMIT` (default 250), plus the existing `META_*`, `WHATSAPP_*`, `ADA_DRY_RUN_SOCIAL`, `ADA_ADMIN_TOKEN`.

## Connecting the accounts (owner checklist)
1. **Meta business setup**: a Meta Business portfolio, a Facebook Page, an **Instagram professional (Business or Creator) account linked to that Page**. If the Page requires Page Publishing Authorization, complete it first (publishing is refused otherwise).
2. **Meta app** (developers.facebook.com): add Instagram, Facebook Login for Business and WhatsApp products. Permissions: Instagram `instagram_basic`, `instagram_content_publish`, `pages_read_engagement`; Facebook Pages `pages_manage_posts`, `pages_read_engagement` (also `pages_manage_engagement`, `pages_read_user_engagement` per the Pages posts guide); WhatsApp `whatsapp_business_messaging`, `whatsapp_business_management`. Development mode lets you test with your own roles; **App Review + Business Verification** are needed for other accounts and production use of Advanced Access.
3. **Tokens**: short-lived tokens last hours; a long-lived user token lasts about 60 days; a Page token derived from a long-lived user token has no expiration date (Meta, updated 2026-06-30). Recommended: a Business Integration System User token. Put `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID`, `META_APP_ID`, `META_APP_SECRET` in the environment. Never commit them.
4. **WhatsApp Cloud API**: create a WhatsApp Business Account and phone number, set `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`; in the app dashboard point the webhook to `https://<api-host>/webhooks/whatsapp` (verify token above, subscribe to `messages`; set `META_APP_SECRET` so signatures are checked, mandatory in production). Create and get approved one utility/marketing **template** with one body variable (language `tr`) and set `WHATSAPP_TEMPLATE_DIGEST`: without it free-form messages only reach users whose 24 h window is open.
5. Go live: set the credentials, check `/admin/social/posts` (dry-run entries show what would be sent), then set `ADA_DRY_RUN_SOCIAL=0`. Leave `ADA_SOCIAL_AUTOAPPROVE` unset to keep a human approval step.

## Platform limits (official, fetched 2026-11-27)
| Platform | Limit | Source |
|---|---|---|
| Instagram | JPEG only; `image_url` must be public (Meta cURLs it); 100 API-published posts per 24 h at `media_publish` (carousel = 1 post), the carousel section states 50: the engine enforces 50; carousel max 20 items; stories via `media_type=STORIES`; `GET /{ig-user}/content_publishing_limit`; caption 2200 chars | developers.facebook.com/docs/instagram-platform/content-publishing (updated 2026-10-20) |
| Facebook Page | `POST /{page}/feed` (message, link) and `/{page}/photos` (url, caption); `scheduled_publish_time` 10 min to 30 days ahead | developers.facebook.com/docs/pages-api/posts (updated 2026-04-17) |
| WhatsApp | free-form (service) messages only inside the 24 h customer-service window, else approved templates; opt-in required; messaging limit 250 unique recipients per 24 h for new portfolios, 2,000 after verification, then 10,000 / 100,000 / unlimited | developers.facebook.com/docs/whatsapp/cloud-api/guides/send-messages (2026-11-04), /docs/whatsapp/messaging-limits (2026-05-21) |
| Tokens | see step 3 | developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived |

Not verified by fetch: the dedicated WhatsApp image-message and media-upload pages (the engine sends `type=image` with a public `link`, same Messages API) and exact Meta review timelines. These paths are covered only by mocked-HTTP tests: **no real Meta call has been made**.

## Manual workflow (no credentials needed)
Open the admin social center (or call `GET /v1/stories/:ref/share`): download the four cards, copy `whatsappText`, `instagram.caption` (+ hashtags) and `facebook.message`, post by hand. Instagram feed captions cannot hold links: say "link biyografide" and keep the tracked short link in the bio, or add `instagram.linkStickerUrl` as a link sticker on a Story. The share endpoint works even for stories the autopilot would refuse; its `autopost` field lists why.

## Legal and editorial rules (enforced in code)
- `canAutopost` (CONTENT-POLICY section 10): sources must allow social use, no sensitive classes, no election-political items, no AI-blocked stories, no stories older than 12 h. In election mode, `siyaset` stories are blocked as well, and election/sensitive stories never get an emoji or an AI line. Digests silently drop ineligible items.
- Publisher photos appear only when `canUseImage(policy, 'social')` (or `'og'` for the 1200x630 card) and the image row is `allowed`; otherwise the card is typographic. Photo cards carry `Görsel: <source>`; every card names the source (`Kaynak: ...`). A photo that cannot be fetched degrades to a typographic card that is not cached.
- AI text carries the label ("AI özeti" chip on cards, an AI line in captions). Neutral wording, no clickbait.
- WhatsApp: only users who wrote BAŞLA/START are on the list; STOP/DUR/İPTAL opts out immediately and the number is never messaged again.
- No IP or User-Agent is stored for clicks.

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Posts end as `dry_run` | `ADA_DRY_RUN_SOCIAL=1`, or credentials for that channel are missing (the `error` field says "credentials missing") |
| Post is `blocked` | read `blockedReason` (e.g. `source-not-social:<id>`: that source's license is not `snippet+ai+social`; `sensitive:*`; `election-political`; `older-than-12h`) |
| Card shows a gradient instead of a photo | the source lacks `images.social` + `license.socialImages`, or the image row is not `allowed`: by design |
| Instagram rejects the image | must be JPEG on a public URL: use the `.jpg` form of the og route and make sure `ADA_API_URL` is reachable from the internet |
| Instagram "limit reached" | the post stays queued (retryable); check `content_publishing_limit` |
| WhatsApp error 131047 / nothing delivered | outside the 24 h window a template is required: set `WHATSAPP_TEMPLATE_DIGEST` |
| `/l/<code>` redirects home | unknown or expired code; short links are minted per subject and channel |
| Cards look stale | cache key includes content and `TEMPLATE_VERSION` in `render.ts`; delete the cache dir to force |
| Webhook returns 401 | `META_APP_SECRET` differs from the app's secret |

Sample renders: `docs/design/samples/social-prod-*.png`; regenerate: `pnpm --filter @ada/api exec tsx src/modules/social/cli/render-samples.ts <outDir>`.
