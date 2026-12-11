# web-admin progress
- Architecture: admin lives outside [locale] (own root layout `app/admin/layout.tsx`, noindex). Session = signed httpOnly cookie (`lib/admin/session.ts`), guard in `lib/admin/proxy.ts` (called from `src/proxy.ts`, one-line edit logged in DEVIATIONS), browser talks to `/admin/api/*` (route handler adds bearer + checks CSRF header), pages are client components (TanStack Query). Copy is bilingual inline `L("tr","en")`.
- [x] lib/admin (session, api, proxy), route handlers (api/[...path], api/session), root layout, login, disabled screen, shell, ui primitives.
- [x] screens built (all 11) + vitest (26 tests: session, csrf, proxy, route, login)
- [x] verified: tsc clean, vitest 89 pass (26 admin), next build ok, biome/check:colors/check-logical-props clean, curl login+CSRF+PATCH e2e, token not in .next/static, disabled screen (503/disabled UI), light/dark/mobile/error screenshots. DONE.
- Verify env: ADA_DB_PATH=.tmp/web-admin/ada.db, API on :5611 (ADA_ADMIN_TOKEN=test-admin-token-1234567890), web on :5612 ADA_API_URL=http://127.0.0.1:5611.
