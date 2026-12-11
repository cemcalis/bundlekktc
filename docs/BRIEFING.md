# Günün Özeti (audio briefing)

Bundle's "AI Daily Summary" is a sheet with a summary per story and an audio player. Ours adds: ranked 5-8 stories with
a 2-sentence summary each, a source chip and age per story, an area filter (district), previous/next *story*, a progress bar
split per story, speeds 0.75-2x, voice choice, Kolay-mod aware controls, and no server audio (the device speaks).

## API: `GET /v1/briefing/today?locale=&district=&topic=&edition=`
- `apps/api/src/modules/briefing/` (`script.ts` pure builder, `service.ts` picking + cache, `routes.ts`, `schema.ts`).
- Candidates: visible stories of the last 36 h, `ai_blocked = 0`, `sensitive_class IS NULL`, election-political excluded in election mode; breaking, then KKTC region, then heat. Max 3 per category, repeated headlines dropped, 8 items max. Fewer than 5 are returned as-is (never padded); none gives 404 `not_found`.
- Summary = the gated AI summary (`ensureStoryAi`, so source AI permission and all gates apply), cut to 2 sentences. Fallback (`summaryKind: "excerpt"`): the policy-clamped excerpt of a source whose `content.mode` allows excerpts. Summary mode only: no publisher body text is ever used.
- `script`: `sentences[]` (`intro | marker | headline | summary | source | outro`, each with `startMs`/`durationMs` estimated at 1x: 380 ms per word plus comma/full-stop pauses), `chapters[]` (one per story: first/last sentence id and time range), `totalMs`, `lang: "tr-TR"`. The spoken script is always Turkish (story text is Turkish); `locale` only localises `title`/`aiLabel`.
- Cached per edition (`morning` < 15:00 KKTC, `evening`) + locale + district + topic, rebuilt at most every 10 min, concurrent requests share one build. `generatedAt` is the edition start (stable), so the **ETag only changes when the ranked content changes**; `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=600`, 304 on `If-None-Match`.
- Tests: `apps/api/test/briefing/{script,routes}.test.ts`.

## Clients
| | Mobile (`apps/mobile/src/features/briefing`) | Web (`apps/web/src/features/briefing`, route `/gunun-ozeti`) |
|---|---|---|
| Entry | `BriefingCard` replaces `DigestCard` in `FeedScreen` (falls back to `DigestCard` while there is no briefing); route `src/app/gunun-ozeti.tsx` | `BriefingHomeCard` in `HomePage` (renders nothing without a briefing) |
| UI | `BriefingSheet` (existing glass `Sheet`, player pinned in the footer) and `BriefingScreen` | server page + client `BriefingView` (sticky player beside the list on `lg`) |
| Voice | `expo-speech` ~58: one utterance per sentence, Turkish voice ranked premium > enhanced > default, picker cycles up to 6 | Web Speech API; voice `<select>`; text-only fallback with a notice when unsupported |
| Lifecycle | closing the sheet / leaving the screen stops and resets; app to background pauses (position kept); starting it stops the digest player | `pagehide` / unmount cancels speech |
| Kolay mod | bigger buttons (`minTap`), 76 pt play, no area filter, no voice picker | `in-data-[easy=1]:hidden` on filter and voice picker, 44 px+ targets |
| State machine | `machine.ts` (pure, tested in `apps/mobile/test/briefing-machine.test.ts`) | identical copy `machine.ts` (tested in `apps/web/test/briefing-machine.test.ts`): change both together |

Rules of the player: previous story restarts the current story when more than 1 sentence in, otherwise goes to the one before (or the intro); next goes to the next story, then the outro, then ends. Speed steps 0.75, 1, 1.25, 1.5, 2 (stored). Progress bar = one segment per story (tap to jump) plus elapsed / total at the current speed (estimates).

## Not possible with the installed libraries
- **Lock-screen / now-playing controls on mobile**: `expo-speech` is not a media session and neither `expo-audio` nor `expo-av` nor a media-control module is installed; adding one needs a native build and real audio files. Speech also stops in the background on iOS/Android, hence "pause when the app leaves the foreground". Web: no `mediaSession` (speechSynthesis does not create one).
- Real voices were not exercised in headless Chrome (0 voices). The player was exercised with a fake `speechSynthesis` (see `docs/progress/briefing.md`).

## Deep link for push / widgets ("open briefing")
- Web: `https://<domain>/gunun-ozeti` (optional `?district=girne`). API field `appLink` / `path` of the payload give the same.
- App: `ada://gunun-ozeti` (Expo Router route `gunun-ozeti`, works as-is through `+native-intent`, since unknown paths pass through).
- The Daily digest push currently uses `/ozet` (older digest screen). To open the briefing instead, set the payload `data.url` to `ada://gunun-ozeti` / `path: "/gunun-ozeti"`. One optional line would make `mapSitePath` (`features/push/route.ts`, not edited here) explicit: `if (a === "gunun-ozeti") return "/gunun-ozeti";`. Widgets: same URL.
