# Growth: accounts and gentle invitations (growth-engineer, 2026-12-08)

Goal: people keep Ada close (widget / home screen / app) and, if they want, keep their saved stories across devices
(free account). Everything stays optional. No dark patterns: every prompt closes with one tap, "Don't show again" is one
tap, nothing counts down, nothing guilt-trips, and the news is never blocked.

## Accounts (free, anonymous-first)

Ada works without an account; the anonymous device profile stays the default. An account is only a way to carry that
profile to another device.

- Sign-in methods: **email code** (6 digits, 10 minutes, hashed with an HMAC pepper, 5 attempts, 30 s between sends,
  3 per hour per address, constant-time compare), **passkeys** (WebAuthn: ES256/RS256, attestation `none`, own minimal
  CBOR decoder, no new dependency), **Sign in with Apple / Google** (ID-token verification against the providers' JWKS;
  **disabled until the owner sets client ids**, never faked). No passwords exist.
- Sessions: opaque random tokens, only the SHA-256 is stored, rotated through `POST /v1/accounts/session/refresh`,
  listed per device, ended one by one or everywhere.
- Merge on first sign-in: the device's saves, follows and mutes (and the other synced profile tables) are copied into the account's hidden
  "home" device (`devices.app_version = 'account-home'`, excluded from push recipients). Afterwards every device linked
  to the account reads and writes that home through `dataOwnerId()` (profile, For You feed, push recipient follows).
  Notification preferences and push tokens stay per device on purpose (a phone and a laptop want different alerts).
- Privacy: the email is stored only as an HMAC (lookup) plus a masked hint (`a***@gmail.com`); logs never contain codes,
  tokens or addresses. Account deletion removes the account, identities, sessions, passkeys, challenges and the home
  data; the anonymous device profile stays. `GET /v1/accounts/export` returns the JSON copy (KVKK / GDPR).
- Admin sees only the count: `GET /v1/admin/accounts/stats` (admin token): accounts, by provider, sessions.

### Endpoints (all in OpenAPI, `cache-control: private, no-store`)

| Method + path | Auth | What |
|---|---|---|
| `GET /v1/accounts/providers` | none | which methods are on (email, passkey, apple, google + client ids) |
| `POST /v1/accounts/email/request` | none | send a code (always `ok`, never says if the address exists) |
| `POST /v1/accounts/email/verify` | device | sign in / create, merge the anonymous profile |
| `POST /v1/accounts/apple`, `/google` | device | ID-token sign-in (503 until client ids are set) |
| `POST /v1/accounts/passkeys/register/options` + `/verify` | session or device | add or create a passkey |
| `POST /v1/accounts/passkeys/login/options` + `/verify` | none / device | passkey sign-in |
| `GET /v1/accounts/me`, `POST /session/refresh` | session | account, rotate token |
| `GET /v1/accounts/sessions`, `DELETE /sessions/:id`, `POST /signout` | session | devices, end one, sign out (all) |
| `GET /v1/accounts/export`, `DELETE /v1/accounts/me` | session | data export, delete account |

### Configuration (everything optional, no key needed to run)

| Variable | Default | Effect |
|---|---|---|
| `ADA_SMTP_URL` | unset | `smtp://user:pass@host:587` or `smtps://...`; unset = **dev transport** (code written to the server log, no mail) |
| `ADA_MAIL_FROM` | `Ada <no-reply@adahaber.example>` | sender |
| `ADA_APPLE_CLIENT_IDS`, `ADA_GOOGLE_CLIENT_IDS` | unset | comma lists; also settable in admin settings `accounts.apple.clientids` / `accounts.google.clientids`. Unset = the provider button does not appear |
| `ADA_WEBAUTHN_RP_ID`, `ADA_WEBAUTHN_ORIGINS` | derived from the site URL | passkey relying party |
| `ADA_AUTH_PEPPER` | generated once, kept in `account_meta` | HMAC pepper for codes and email lookup. Set it BEFORE the first account exists; the API refuses to start if it differs from the pepper stored with existing accounts (set it to `account_meta.pepper` then) |

Owner action to turn on real email: set `ADA_SMTP_URL` (any SMTP relay with a free tier works). Nothing else is needed.

## Prompts engine (`packages/shared/src/growth/prompts.ts`)

Pure, platform-neutral logic used by web (localStorage `ada-growth`) and mobile (AsyncStorage `ada.f.growth`). State never
leaves the device; the only thing sent is `prompt_shown` / `prompt_accept` / `prompt_dismiss` through the existing events
pipeline with `{id, variant, placement, surface}`.

| Prompt | Fires after | Placement |
|---|---|---|
| `widget` (native) | 2nd visit, 3rd read, first save or push opt-in | card (feed), banner (story), sheet (after a value moment) |
| `storyWidget` (native) | story with a live timeline, after the first screen | banner / sheet: "Bu haberi widget'ta takip et" |
| `install` (web) | warm user + `beforeinstallprompt` or iOS Safari | card/banner; iOS gets the Share -> Add to Home Screen guide |
| `app` (web, phone browser) | 3rd visit | card |
| `account` | save, follow, push opt-in, district alerts, syncing saves, or 3 visits / 6 reads | sheet after a value moment, otherwise card/banner |

Rules, all enforced and unit-tested: at most **one prompt per session**; 24 h between prompts unless the user just did
something valuable; after "Not now" it returns after **3, then 7, then 21 days**; five dismissals or one "Don't show again"
ends it; accepted prompts rest 30 days; **never** on 404, legal pages, admin, onboarding, settings or full-screen readers
(Kısa, Okuyucu, games, Dinle, Ask); **never over an article's first screen** (value moments there get a one-line note);
in **Kolay mod** only a calm one-line note, never a modal, never animated. The A/B variant (copy with or without the
second line) is deterministic from the install seed. A prompt disappears when the screen changes.

## Where it lives

- Web: `apps/web/src/features/growth/` (`GrowthMount` records visits/reads and listens for value moments, `GrowthSlot`
  puts a card between feed items below the viewport (no layout shift) and a slim banner above the footer,
  `StoryGrowthHint` on the story page, `/ayarlar/widget` install guides with live previews from `/api/v1/widget/top`,
  `/ayarlar/hesap` sign-in, devices, export, delete). Copy: `Growth` namespace (`messages.ts`, tr + en).
- Mobile: `apps/mobile/src/features/growth/` (`GrowthHost` in the root layout, `WidgetHowTo` animated iOS how-to,
  `WidgetGuideScreen` `/widget-guide`, `AccountScreen` `/account`, `StoryGrowthHint` in the reader pager, `session.ts`
  with the token in SecureStore). Onboarding has a skippable fourth step (widget + account). Settings has two rows.
  Android uses `requestPin` and stops asking once `widgetStatus().widgets > 0`; iOS has no detection API, so the guide
  is the only path and the prompt backs off by the rules above.
- API: `apps/api/src/modules/accounts/` (tables, service, routes, mail, oauth, passkeys, cbor, link).

## Verifying

```
pnpm --filter @ada/api exec vitest run test/accounts      # 27 tests: OTP, merge, delete, export, passkeys, JWKS, SMTP
pnpm --filter @ada/shared exec vitest run test/growth-prompts.test.ts
pnpm --filter @ada/web exec vitest run test/growth.test.ts
pnpm --filter @ada/mobile exec vitest run test/growth.test.ts
ADA_DB_PATH=$PWD/.tmp/growth/e2e.db pnpm --filter @ada/api exec tsx src/cli/growth-e2e.ts   # real HTTP, dev mail transport: sign-in, merge, 2nd device, export, delete (~35 s)
```

## What is not proven (honest list)

- Real SMTP, real Apple/Google tokens and real passkey ceremonies on a device were not exercised (no keys, no hardware);
  they are covered by offline tests with a software authenticator, a local RSA JWKS and a local SMTP server.
- Mobile: native passkeys and the Apple/Google buttons are not shipped (email code only); web has passkeys, Google and Apple
  loaders that stay hidden until client ids exist.
- iOS offers no way to ask "is the widget installed", so the widget prompt can repeat (with the backoff) for people who
  already added it.
