import type { Entries } from "./define";

export const libraryStrings = {
  "library.savedTitle": ["Kaydedilenler", "Saved"],
  "library.savedEmpty": ["Henüz kaydettiğiniz haber yok.", "You have not saved any stories yet."],
  "library.savedEmptyHint": [
    "Haber kartındaki işarete dokunarak kaydedin; çevrimdışı da okunur.",
    "Tap the bookmark on a story to keep it, even offline.",
  ],
  "library.savedCount": [
    "{count, plural, one {# haber} other {# haber}}",
    "{count, plural, one {# story} other {# stories}}",
  ],
  "library.historyTitle": ["Okuma geçmişi", "Reading history"],
  "library.historyEmpty": ["Okuma geçmişiniz boş.", "Your reading history is empty."],
  "library.clearHistory": ["Geçmişi temizle", "Clear history"],
  "library.historyCleared": ["Geçmiş temizlendi", "History cleared"],
  "library.offlineBadge": ["Çevrimdışı okunabilir", "Available offline"],
} satisfies Entries;
