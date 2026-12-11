import type { Entries } from "./define";

export const digestStrings = {
  "digest.title": ["Günün Özeti", "Daily briefing"],
  "digest.morning": ["Sabah bülteni", "Morning edition"],
  "digest.evening": ["Akşam bülteni", "Evening edition"],
  "digest.play": ["Oynat", "Play"],
  "digest.pause": ["Duraklat", "Pause"],
  "digest.prev": ["Önceki haber", "Previous story"],
  "digest.next": ["Sonraki haber", "Next story"],
  "digest.speed": ["Hız", "Speed"],
  "digest.speedValue": ["{value}x", "{value}x"],
  "digest.sleep": ["Uyku zamanlayıcısı", "Sleep timer"],
  "digest.sleepOff": ["Kapalı", "Off"],
  "digest.sleepMins": ["{count} dk", "{count} min"],
  "digest.sleepEnd": ["Bülten sonunda", "End of briefing"],
  "digest.sleepActive": ["{count} dk sonra duracak", "Stops in {count} min"],
  "digest.unavailable": ["Bugün için bülten henüz hazır değil.", "Today’s briefing is not ready yet."],
  "digest.unavailableHint": [
    "Yeni bülten sabah ve akşam yayınlanır.",
    "New editions are published in the morning and evening.",
  ],
  "digest.noVoice": [
    "Bu cihazda bu dil için ses bulunamadı. Varsayılan ses kullanılacak.",
    "No voice for this language was found. The default voice will be used.",
  ],
  "digest.items": ["Gündem başlıkları", "Headlines"],
  "digest.nowPlaying": ["Şimdi çalıyor", "Now playing"],
  "digest.openStory": ["Haberi aç", "Open story"],
  "digest.aiNote": ["Bu bülten yapay zekâ ile derlendi.", "This briefing was compiled with AI."],
  "digest.share": ["Bülteni WhatsApp’ta paylaş", "Share the briefing on WhatsApp"],
  "digest.progress": ["{current}/{total}", "{current}/{total}"],
  "digest.close": ["Oynatıcıyı kapat", "Close player"],
} satisfies Entries;
