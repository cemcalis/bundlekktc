import { registerDictionary, type TKey, useI18n } from "@/i18n";

/** [tr, en]: plain Turkish first; other locales fall back to English through the translator. */
const entries = {
  "briefing.title": ["Günün Özeti", "Daily briefing"],
  "briefing.cardSub": ["{count} haber, {minutes} dakika", "{count} stories, {minutes} min"],
  "briefing.listen": ["Dinle", "Listen"],
  "briefing.edition.morning": ["Sabah", "Morning"],
  "briefing.edition.evening": ["Akşam", "Evening"],
  "briefing.scope": ["Bölge", "Area"],
  "briefing.scopeAll": ["Tüm KKTC", "All of KKTC"],
  "briefing.storyCount": ["{count} haber, yaklaşık {minutes} dk", "{count} stories, about {minutes} min"],
  "briefing.sourcesMore": ["+{count} kaynak", "+{count} sources"],
  "briefing.fromSource": ["Kaynağın kısa açıklaması", "Short note from the source"],
  "briefing.openStory": ["Haberi aç", "Open story"],
  "briefing.nowPlaying": ["Şimdi okunuyor", "Now playing"],
  "briefing.storyOf": ["Haber {current}/{total}", "Story {current} of {total}"],
  "briefing.intro": ["Giriş", "Intro"],
  "briefing.outro": ["Kapanış", "Outro"],
  "briefing.play": ["Dinle", "Play"],
  "briefing.pause": ["Duraklat", "Pause"],
  "briefing.replay": ["Baştan dinle", "Play again"],
  "briefing.prev": ["Önceki haber", "Previous story"],
  "briefing.next": ["Sonraki haber", "Next story"],
  "briefing.speed": ["Okuma hızı {value} kat. Değiştirmek için dokunun", "Speed {value}x. Tap to change"],
  "briefing.voice": ["Ses: {name}. Değiştirmek için dokunun", "Voice: {name}. Tap to change"],
  "briefing.stop": ["Durdur", "Stop"],
  "briefing.goTo": ["{n}. habere git", "Go to story {n}"],
  "briefing.time": ["{elapsed} / {total}", "{elapsed} / {total}"],
  "briefing.unavailable": ["Bugünün özeti henüz hazır değil", "Today’s briefing is not ready yet"],
  "briefing.unavailableHint": [
    "Haberler geldikçe burada toplanır. Biraz sonra tekrar bakın.",
    "It fills up as stories arrive. Check again in a little while.",
  ],
  "briefing.noVoice": [
    "Bu cihazda Türkçe ses yok. Yazıyı okuyabilirsiniz; dinlemek için cihaz ayarlarından Türkçe ses indirin.",
    "This device has no Turkish voice. You can read the text; to listen, download a Turkish voice in the device settings.",
  ],
  "briefing.speechOff": [
    "Bu cihazda sesli okuma kullanılamıyor. Özeti yazıdan okuyabilirsiniz.",
    "Spoken reading is not available on this device. You can read the briefing instead.",
  ],
  "briefing.more": ["Uyku zamanlayıcısı ve bülten metni", "Sleep timer and full bulletin"],
  "briefing.retry": ["Tekrar dene", "Try again"],
} satisfies Record<string, readonly [string, string]>;

export type BKey = keyof typeof entries;
const tr: Record<string, string> = {};
const en: Record<string, string> = {};
for (const [k, [a, b]] of Object.entries(entries)) {
  tr[k] = a;
  en[k] = b;
}
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number>;
export function useBT() {
  const i = useI18n();
  const t = (key: BKey, values?: Values) => i.t(key as unknown as TKey, values as never);
  return Object.assign(t, { locale: i.locale, intl: i.intl });
}
